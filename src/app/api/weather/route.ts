import { z } from "zod";

export const runtime = "nodejs";
const TIMEOUT_MS = 3000;
const headers = { "Cache-Control": "private, no-store" };
const failure = (status: number) => new Response(null, { status, headers });

// Open-Meteo WMO codes: https://open-meteo.com/en/docs
const conditions: Readonly<Record<number, string>> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Rime fog",
  51: "Light drizzle",
  53: "Drizzle",
  55: "Dense drizzle",
  56: "Light freezing drizzle",
  57: "Dense freezing drizzle",
  61: "Light rain",
  63: "Rain",
  65: "Heavy rain",
  66: "Light freezing rain",
  67: "Heavy freezing rain",
  71: "Light snow",
  73: "Snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Light showers",
  81: "Showers",
  82: "Violent showers",
  85: "Light snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm with hail",
  97: "Heavy thunderstorm",
  99: "Thunderstorm with heavy hail",
};

type WeatherScene =
  | "clear"
  | "partly-cloudy"
  | "cloudy"
  | "fog"
  | "drizzle"
  | "rain"
  | "snow"
  | "storm";

function sceneOf(code: number): WeatherScene | undefined {
  if (!(code in conditions)) return;
  if (code === 0 || code === 1) return "clear";
  if (code === 2) return "partly-cloudy";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 57) return "drizzle";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  return "storm";
}

const forecast = z.object({
  current: z.object({
    temperature_2m: z.number(),
    weather_code: z.int(),
    is_day: z.union([z.literal(0), z.literal(1)]),
  }),
  daily: z.object({
    time: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).length(5),
    temperature_2m_max: z.array(z.number()).length(5),
    temperature_2m_min: z.array(z.number()).length(5),
  }),
});

function grid(value: string | null, limit: number) {
  if (!value || !/^-?\d+(?:\.\d+)?$/.test(value)) return;
  const n = Number(value);
  if (Math.abs(n) <= limit) return String(Math.round(n * 10) / 10);
}

function locationOf(headers: Headers) {
  const latitude = grid(headers.get("x-vercel-ip-latitude"), 90);
  const longitude = grid(headers.get("x-vercel-ip-longitude"), 180);
  if (!latitude || !longitude) return;
  try {
    const place = decodeURIComponent(
      headers.get("x-vercel-ip-city") ?? "",
    ).trim();
    if (place && place.length <= 100 && !/\p{Cc}/u.test(place))
      return { place, latitude, longitude };
  } catch {
    // Malformed percent encoding is not a usable place name.
    return;
  }
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (request.headers.get("origin") !== url.origin) return failure(403);
  if (url.search) return failure(400);
  // Opt in each production ingress only after verifying geo ownership and shared WAF rate-limit coverage.
  if (
    process.env.VERCEL !== "1" ||
    process.env.VERCEL_ENV !== "production" ||
    url.protocol !== "https:" ||
    !process.env.WEATHER_VERIFIED_HOSTS?.split(",").includes(url.host) ||
    !request.headers.get("x-vercel-id")
  )
    return failure(503);
  // Next may expose an empty stream even for a bodyless POST. Reject the first chunk.
  if (request.body) {
    try {
      const reader = request.body.getReader();
      if (!(await reader.read()).done) {
        await reader.cancel();
        return failure(400);
      }
    } catch {
      return failure(400);
    }
  }
  const location = locationOf(request.headers);
  if (!location) return failure(422);
  const { place, latitude, longitude } = location;
  const upstream = new URL("https://api.open-meteo.com/v1/forecast");
  upstream.search = new URLSearchParams({
    latitude,
    longitude,
    current: "temperature_2m,weather_code,is_day",
    daily: "temperature_2m_max,temperature_2m_min",
    timezone: "auto",
    forecast_days: "5",
  }).toString();
  try {
    const response = await fetch(upstream, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([
        request.signal,
        AbortSignal.timeout(TIMEOUT_MS),
      ]),
    });
    if (!response.ok) return failure(response.status === 429 ? 429 : 503);
    const { current, daily } = forecast.parse(await response.json());
    const condition = conditions[current.weather_code];
    const scene = sceneOf(current.weather_code);
    if (!condition || !scene) return failure(503);
    const days = daily.time.map((date, i) => ({
      date,
      highC: daily.temperature_2m_max[i],
      lowC: daily.temperature_2m_min[i],
    }));
    return Response.json(
      {
        place,
        temperatureC: current.temperature_2m,
        condition,
        scene,
        isDay: current.is_day === 1,
        forecast: days,
      },
      { headers },
    );
  } catch {
    // Neither upstream errors nor URLs with location data belong in responses or logs.
    return failure(503);
  }
}
