import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "./route";

const origin = "https://direct.example";
const location = {
  "x-vercel-id": "edge-request",
  "x-vercel-ip-city": "S%C3%A3o%20Paulo",
  "x-vercel-ip-latitude": "-23.55321",
  "x-vercel-ip-longitude": "0",
};
function request(headers = {}, init: RequestInit = {}, query = "") {
  return new Request(`${origin}/api/weather${query}`, {
    method: "POST",
    headers: { origin, ...location, ...headers },
    ...init,
  });
}

const environment = process.env;
test.beforeEach(() => {
  process.env = {
    ...environment,
    VERCEL: "1",
    VERCEL_ENV: "production",
    WEATHER_VERIFIED_HOSTS: "direct.example",
  };
});
test.afterEach(() => {
  process.env = environment;
});

test("unverified origins, deployments and client parameters never cause an upstream request", async (t) => {
  const upstream = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(),
  );
  for (const req of [
    request({ origin: "" }),
    request({ origin: "https://other.example" }),
    request({}, { body: "Paris" }),
    request({ "content-length": "0" }, { body: "Paris" }),
    request({}, {}, "?city=Paris"),
    request({ "x-vercel-id": "" }),
  ]) {
    const response = await POST(req);
    assert.ok(!response.ok);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  }
  for (const patch of [
    { VERCEL: "" },
    { VERCEL_ENV: "preview" },
    { WEATHER_VERIFIED_HOSTS: "" },
    { WEATHER_VERIFIED_HOSTS: "proxy.example" },
  ]) {
    const original = process.env;
    process.env = { ...original, ...patch };
    assert.equal((await POST(request())).status, 503);
    process.env = original;
  }
  assert.equal(upstream.mock.callCount(), 0);
});

test("missing or invalid platform locations cannot be supplied by a client IP header", async (t) => {
  const upstream = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(),
  );
  for (const [key, value] of [
    ["latitude", ""],
    ["latitude", "90.1"],
    ["longitude", "-181"],
    ["longitude", "NaN"],
    ["longitude", "1,2"],
    ["city", "%EE"],
    ["city", "%20"],
    ["city", "%00"],
  ]) {
    const response = await POST(
      request({
        [`x-vercel-ip-${key}`]: value,
        "x-forwarded-for": "192.0.2.1",
      }),
    );
    assert.equal(response.status, 422);
  }
  assert.equal(upstream.mock.callCount(), 0);
});

test("only coarse coordinates and weather forecast fields leave the server, and only display data returns", async (t) => {
  const upstream = t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      latitude: -23.6,
      current: { temperature_2m: 21.4, weather_code: 2, is_day: 1 },
      daily: {
        time: [
          "2026-12-26",
          "2026-12-27",
          "2026-12-28",
          "2026-12-29",
          "2026-12-30",
        ],
        temperature_2m_max: [25.2, 26.8, 22.1, 23.4, 24.0],
        temperature_2m_min: [17.5, 18.0, 16.4, 15.9, 17.2],
      },
    }),
  );
  const response = await POST(request({ cookie: "session=ignored" }));
  assert.deepEqual(await response.json(), {
    place: "São Paulo",
    temperatureC: 21.4,
    condition: "Partly cloudy",
    scene: "partly-cloudy",
    isDay: true,
    forecast: [
      { date: "2026-12-26", highC: 25.2, lowC: 17.5 },
      { date: "2026-12-27", highC: 26.8, lowC: 18.0 },
      { date: "2026-12-28", highC: 22.1, lowC: 16.4 },
      { date: "2026-12-29", highC: 23.4, lowC: 15.9 },
      { date: "2026-12-30", highC: 24.0, lowC: 17.2 },
    ],
  });
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const [input, init] = upstream.mock.calls[0].arguments;
  const url = new URL(String(input));
  assert.equal(
    url.origin + url.pathname,
    "https://api.open-meteo.com/v1/forecast",
  );
  assert.deepEqual(
    [...url.searchParams],
    [
      ["latitude", "-23.6"],
      ["longitude", "0"],
      ["current", "temperature_2m,weather_code,is_day"],
      ["daily", "temperature_2m_max,temperature_2m_min"],
      ["timezone", "auto"],
      ["forecast_days", "5"],
    ],
  );
  assert.ok(init);
  assert.equal(init.headers, undefined);
  assert.equal(init.body, undefined);
  assert.equal(init.redirect, "error");
});

test("bad forecasts, network failures and rate limits return no details or retries", async (t) => {
  const upstream = t.mock.method(globalThis, "fetch");
  const validDaily = {
    time: [
      "2026-12-26",
      "2026-12-27",
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
    ],
    temperature_2m_max: [20, 21, 22, 19, 18],
    temperature_2m_min: [11, 12, 13, 10, 9],
  };
  for (const [result, status] of [
    [new Response("private", { status: 429 }), 429],
    [new Response("private", { status: 502 }), 503],
    [new Response("private"), 503],
    [
      Response.json({
        current: { temperature_2m: null, weather_code: 0, is_day: 1 },
        daily: validDaily,
      }),
      503,
    ],
    [
      Response.json({
        current: { temperature_2m: 23, weather_code: 333, is_day: 1 },
        daily: validDaily,
      }),
      503,
    ],
    [
      Response.json({
        current: { temperature_2m: 23, weather_code: 0, is_day: 1 },
        daily: { ...validDaily, time: validDaily.time.slice(0, 3) },
      }),
      503,
    ],
    [new Error("private"), 503],
  ] as const) {
    upstream.mock.mockImplementation(async () => {
      if (result instanceof Error) throw result;
      return result;
    });
    const response = await POST(request());
    assert.equal(response.status, status);
    assert.equal(await response.text(), "");
  }
  assert.equal(upstream.mock.callCount(), 7);
});

for (const kind of ["timeout", "cancel"]) {
  test(`${kind} aborts the upstream fetch`, async (t) => {
    const deadline = new AbortController();
    const visitor = new AbortController();
    const timeout = t.mock.method(
      AbortSignal,
      "timeout",
      () => deadline.signal,
    );
    const upstream = t.mock.method(
      globalThis,
      "fetch",
      async (_url: RequestInfo | URL, init?: RequestInit) => {
        const signal = init?.signal;
        if (!signal) throw new Error("No signal");
        return new Promise<Response>((_, reject) =>
          signal.addEventListener("abort", () => reject(signal.reason)),
        );
      },
    );
    const response = POST(request({}, { signal: visitor.signal }));
    const signal = upstream.mock.calls[0].arguments[1]?.signal;
    assert.equal(signal?.aborted, false);
    (kind === "timeout" ? deadline : visitor).abort();
    assert.equal(signal?.aborted, true);
    assert.equal((await response).status, 503);
    assert.equal(timeout.mock.calls[0].arguments[0], 3000);
    assert.equal(upstream.mock.callCount(), 1);
  });
}
