import assert from "node:assert/strict";
import test, { afterEach, beforeEach, type TestContext } from "node:test";
import { POST } from "./route";
import {
  ACCESS_COOKIE,
  issueAccessPass,
} from "@/lib/answer/access-pass.server";
import { answerErrors, topicQuestionsByLanguage } from "@/lib/answer/contract";
import { gatewayResponse } from "../../../../tests/answer-upstream";

const origin = "https://www.simi.host";
const body = {
  question: { type: "text", text: "PRIVATE question" },
};
const answer = JSON.stringify({
  kind: "answer",
  text: "PRIVATE reply",
  references: [],
});
function request(
  headers: Record<string, string> = {},
  payload: unknown = body,
) {
  return new Request(origin + "/api/answer", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      "Sec-Fetch-Site": "same-origin",
      ...headers,
    },
    body: JSON.stringify(payload),
  });
}

const previous = process.env;
beforeEach(() => {
  process.env = {
    ...previous,
    AI_ANSWER_ENABLED: "true",
    AI_GATEWAY_API_KEY: "fixture",
    TURNSTILE_SECRET_KEY: "test-secret",
  };
  delete process.env.VERCEL_ENV;
  delete process.env.VERCEL_OIDC_TOKEN;
});
afterEach(() => {
  process.env = previous;
});

function observe(t: TestContext) {
  const events: string[] = [];
  t.mock.method(console, "info", (line: string) => events.push(line));
  const network = t.mock.method(
    globalThis,
    "fetch",
    async (): Promise<Response> => gatewayResponse(answer),
  );
  return { events, network };
}

test("disabled, missing Gateway credentials and production static keys fail before generation", async (t) => {
  const { network, events } = observe(t);
  delete process.env.AI_ANSWER_ENABLED;
  assert.equal((await POST(request())).status, 503);
  assert.equal(
    (await POST(request({}, { question: { type: "topic", topic: "notes" } })))
      .status,
    503,
  );
  process.env.AI_ANSWER_ENABLED = "true";
  delete process.env.AI_GATEWAY_API_KEY;
  assert.equal((await POST(request())).status, 503);
  process.env.VERCEL_ENV = "production";
  process.env.AI_GATEWAY_API_KEY = "fixture";
  assert.equal((await POST(request())).status, 503);
  assert.equal(network.mock.callCount(), 0);
  assert.equal(events.length, 4);
  assert.ok(events.every((line) => JSON.parse(line).outcome === "unavailable"));
});

test("OIDC enables the real Gateway transport without a static key", async (t) => {
  const { network } = observe(t);
  delete process.env.AI_GATEWAY_API_KEY;
  process.env.VERCEL_ENV = "production";
  const payload = Buffer.from(
    JSON.stringify({ exp: Date.now() / 1000 + 3600 }),
  ).toString("base64url");
  process.env.VERCEL_OIDC_TOKEN = `fixture.${payload}.fixture`;
  const response = await POST(request());
  assert.match(await response.text(), /"status":"complete"/);
  assert.equal(network.mock.callCount(), 1);
  const [url, init] = network.mock.calls[0].arguments;
  assert.equal(new URL(String(url)).hostname, "ai-gateway.vercel.sh");
  const headers = new Headers(init?.headers);
  assert.equal(
    headers.get("ai-language-model-id"),
    "deepseek/deepseek-v4.1-flash",
  );
  assert.equal(headers.get("ai-language-model-streaming"), "true");
  assert.equal(headers.get("ai-gateway-auth-method"), "oidc");
});

test("missing or foreign Origin and conflicting Fetch Metadata are hard denials, even with a pass", async (t) => {
  const { network, events } = observe(t);
  const cookie = `${ACCESS_COOKIE}=${issueAccessPass("www.simi.host")}`;
  const missing = request({ cookie });
  missing.headers.delete("Origin");
  for (const input of [
    missing,
    request({ cookie, Origin: "https://other.example" }),
    request({ cookie, Origin: "null" }),
    ...["cross-site", "same-site", "none", ""].map((site) =>
      request({ cookie, "Sec-Fetch-Site": site }),
    ),
  ]) {
    const response = await POST(input);
    assert.equal(response.status, 403);
    assert.equal((await response.json()).verificationRequired, false);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  assert.equal(network.mock.callCount(), 0);
  assert.equal(events.length, 7);
  for (const line of events) {
    const event = JSON.parse(line);
    assert.equal(event.verificationDecision, "denied");
    assert.equal(event.outcome, "verification_denied");
    assert.equal(event.rateLimitDecision, "app_rejected");
  }
});

test("body bounds, format, schema and legacy history fields fail before a model request", async (t) => {
  const { network, events } = observe(t);
  assert.equal(
    (await POST(request({ "Content-Type": "text/plain" }))).status,
    415,
  );
  for (const text of ["x".repeat(3000), null, 3, " \n", "x".repeat(301)]) {
    const input = request({}, { question: { type: "text", text } });
    assert.equal((await POST(input)).status, 400);
  }
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(
        new TextEncoder().encode('{"question":{"type":"text","text":"'),
      );
      controller.enqueue(new TextEncoder().encode("x".repeat(20_000)));
      controller.close();
    },
  });
  const oversized = new Request(origin + "/api/answer", {
    method: "POST",
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      "Content-Length": "10",
    },
    body: stream,
    duplex: "half",
  } as RequestInit);
  assert.equal((await POST(oversized)).status, 400);
  for (const legacy of [
    { ...body, previous: { question: "hi", text: "prior" } },
    { ...body, lastShownReferences: [{ type: "article", id: "withdrawn" }] },
    { ...body, messages: [{ role: "user", content: "hi" }] },
  ]) {
    assert.equal((await POST(request({}, legacy))).status, 400);
  }
  assert.equal(network.mock.callCount(), 0);
  assert.equal(events.length, 10);
  assert.ok(events.every((line) => JSON.parse(line).outcome === "invalid"));
});

test("bad, expired and wrong-host passes or missing Fetch Metadata require verification before generation", async (t) => {
  const { network, events } = observe(t);
  const missing = request({ "x-turnstile-token": "PRIVATE token" });
  missing.headers.delete("Sec-Fetch-Site");
  for (const input of [
    missing,
    ...[
      "",
      "forged",
      issueAccessPass("www.simi.host", 0),
      issueAccessPass("other.example"),
    ].map((pass) => request({ cookie: `${ACCESS_COOKIE}=${pass}` })),
  ]) {
    const response = await POST(input);
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), {
      error: answerErrors.verification,
      verificationRequired: true,
    });
  }
  assert.equal(network.mock.callCount(), 0);
  assert.equal(events.length, 5);
  for (const line of events) {
    assert.equal(JSON.parse(line).verificationDecision, "challenged");
    assert.doesNotMatch(line, /PRIVATE|forged|simweb_answer_access/);
  }
});

test("ordinary first visit and valid pass without Fetch Metadata each generate once and log only metrics", async (t) => {
  const { network, events } = observe(t);
  const first = request({
    "x-forwarded-for": "203.0.113.1",
    "x-real-ip": "203.0.113.2",
    "cf-connecting-ip": "203.0.113.3",
    "user-agent": "PRIVATE agent",
    "x-vercel-id": "PRIVATE untrusted id",
    "x-turnstile-token": "PRIVATE token",
  });
  const pass = issueAccessPass("www.simi.host");
  const qualified = request({ cookie: `${ACCESS_COOKIE}=${pass}` });
  qualified.headers.delete("Sec-Fetch-Site");
  for (const input of [first, qualified]) {
    const response = await POST(input);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /"status":"complete"/);
  }
  assert.equal(network.mock.callCount(), 2);
  assert.equal(events.length, 2);
  const [a, b] = events.map((line) => JSON.parse(line));
  assert.equal(a.verificationDecision, "skipped");
  assert.equal(b.verificationDecision, "reused");
  assert.notEqual(a.requestId, b.requestId);
  assert.equal(a.model, "deepseek/deepseek-v4.1-flash");
  assert.equal(a.gatewayGenerationId, "gen_01ARZ3NDEKTSV4RRFFQ69G5FAV");
  assert.equal(a.inputTokens, 123);
  assert.equal(a.outputTokens, 17);
  assert.equal(a.cacheReadTokens, 45);
  assert.equal(a.costUsd, 0.00023);
  assert.equal(a.outcome, "success");
  assert.equal(a.rateLimitDecision, "passed");
  assert.equal(typeof a.ttftMs, "number");
  assert.ok(a.ttftMs >= 0 && a.ttftMs <= a.durationMs);
  for (const line of events) {
    assert.doesNotMatch(
      line,
      /PRIVATE|203\.0\.113|test-secret|simweb_answer_access|\n/,
    );
    assert.ok(!line.includes(pass!));
  }
});

for (const [status, outcome, rate, message] of [
  [402, "budget_exceeded", "gateway_402", answerErrors.budget],
  [429, "rate_limited", "upstream_429", answerErrors.limited],
  [503, "unavailable", "passed", answerErrors.unavailable],
  [500, "model_error", "passed", answerErrors.failed],
] as const)
  test(`Gateway HTTP ${status} produces one safe SSE failure and one event`, async (t) => {
    const { network, events } = observe(t);
    const errors = t.mock.method(console, "error", () => {});
    network.mock.mockImplementation(async () =>
      gatewayResponse("", { status }),
    );
    const response = await POST(request());
    assert.equal(response.status, 200);
    const stream = await response.text();
    assert.ok(stream.includes(message));
    assert.doesNotMatch(stream, /PRIVATE|"status":"complete"|"type":"finish"/);
    assert.equal(network.mock.callCount(), 1);
    assert.equal(errors.mock.callCount(), 0);
    assert.equal(events.length, 1);
    assert.doesNotMatch(events[0], /PRIVATE/);
    const event = JSON.parse(events[0]);
    assert.equal(event.outcome, outcome);
    assert.equal(event.rateLimitDecision, rate);
    assert.equal(event.gatewayGenerationId, "gen_01ARZ3NDEKTSV4RRFFQ69G5FAW");
    assert.equal(event.ttftMs, null);
    assert.equal(event.inputTokens, null);
  });

test("a failing event sink cannot break rejection or completion with unavailable usage", async (t) => {
  const { network, events } = observe(t);
  network.mock.mockImplementation(async () =>
    gatewayResponse(answer, { usage: false }),
  );
  const ok = await POST(request());
  assert.match(await ok.text(), /"status":"complete"/);
  const event = JSON.parse(events[0]);
  for (const field of [
    "inputTokens",
    "outputTokens",
    "cacheReadTokens",
    "costUsd",
    "gatewayGenerationId",
  ])
    assert.equal(event[field], null);
  t.mock.method(console, "info", () => {
    throw new Error("sink unavailable");
  });
  assert.equal((await POST(request({ Origin: "null" }))).status, 403);
  assert.match(await (await POST(request())).text(), /"status":"complete"/);
});

test("local cancellation propagates to the Gateway and closes with one aborted event", async (t) => {
  // This verifies AbortSignal propagation in the route only. A deployed client
  // disconnect and its billing effect require an Owner-run Vercel verification.
  const { network, events } = observe(t);
  const controller = new AbortController();
  let abortedAtDisconnect = false;
  network.mock.mockImplementation(async (_url, init) => {
    const signal = init!.signal!;
    controller.abort();
    abortedAtDisconnect = signal.aborted;
    signal.throwIfAborted();
    return gatewayResponse(answer);
  });
  const response = await POST(
    new Request(request(), { signal: controller.signal }),
  );
  const stream = await response.text();
  assert.equal(abortedAtDisconnect, true);
  assert.doesNotMatch(stream, /"status":"complete"|"type":"finish"/);
  assert.equal(network.mock.callCount(), 1);
  assert.equal(events.length, 1);
  assert.equal(JSON.parse(events[0]).outcome, "aborted");
});

test("POST /api/answer drives Topic control.language from Accept-Language while leaving text mode unset", async (t) => {
  const { network } = observe(t);
  const cases = [
    {
      headers: { "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8" },
      payload: { question: { type: "topic", topic: "notes" } },
      expectedLanguage: "zh-CN" as const,
      expectedText: topicQuestionsByLanguage["zh-CN"].notes,
    },
    {
      headers: { "Accept-Language": "en-US,en;q=0.9,zh-CN;q=0.8" },
      payload: { question: { type: "topic", topic: "notes" } },
      expectedLanguage: "en" as const,
      expectedText: topicQuestionsByLanguage.en.notes,
    },
    {
      headers: { "Accept-Language": "en;q=0.5,zh-TW;q=0.9" },
      payload: { question: { type: "topic", topic: "about" } },
      expectedLanguage: "zh-CN" as const,
      expectedText: topicQuestionsByLanguage["zh-CN"].about,
    },
    {
      headers: { "Accept-Language": "zh-CN,zh;q=0.9" },
      payload: { question: { type: "text", text: "What is SimWeb?" } },
      expectedLanguage: undefined,
      expectedText: "What is SimWeb?",
    },
  ];

  const systemPrefixes: string[] = [];
  for (const item of cases) {
    const response = await POST(request(item.headers, item.payload));
    assert.equal(response.status, 200);
    assert.match(await response.text(), /"status":"complete"/);

    const [, init] = network.mock.calls.at(-1)!.arguments;
    const upstreamBody = JSON.parse(String(init?.body)) as {
      prompt: Array<
        | { role: "system"; content: string }
        | { role: "user"; content: { type: "text"; text: string }[] }
      >;
    };
    const prefix = upstreamBody.prompt.slice(0, -1);
    systemPrefixes.push(JSON.stringify(prefix));
    const userMessage = upstreamBody.prompt.at(-1)!;
    assert.equal(userMessage.role, "user");
    const userPayload = JSON.parse(
      userMessage.content.map((part) => part.text).join(""),
    );

    if (item.expectedLanguage) {
      assert.equal(userPayload.control.mode, "topic");
      assert.equal(userPayload.control.language, item.expectedLanguage);
    } else {
      assert.equal(userPayload.control.mode, "text");
      assert.equal("language" in userPayload.control, false);
    }
    assert.equal(userPayload.untrusted.text, item.expectedText);
  }

  assert.equal(new Set(systemPrefixes).size, 1);
});
