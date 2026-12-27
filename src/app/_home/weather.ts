import { z } from "zod";

export const weatherScene = z.enum([
  "clear",
  "partly-cloudy",
  "cloudy",
  "fog",
  "drizzle",
  "rain",
  "snow",
  "storm",
]);
export type WeatherScene = z.infer<typeof weatherScene>;

const forecastDay = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  highC: z.number(),
  lowC: z.number(),
});

const weather = z.object({
  place: z.string().trim().min(1).max(100),
  temperatureC: z.number(),
  condition: z.string().trim().min(1).max(80),
  scene: weatherScene,
  isDay: z.boolean(),
  forecast: z.array(forecastDay).length(5),
});
export type Weather = z.infer<typeof weather>;
const unavailable = "Weather is temporarily unavailable.";
const TIMEOUT_MS = 6000;

export async function currentWeather(signal: AbortSignal) {
  try {
    const response = await fetch("/api/weather", {
      method: "POST",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
    if (response.status === 429)
      return { error: "Too many requests. Try again later." };
    if (response.status === 422)
      return { error: "Couldn't estimate your location from your IP." };
    if (!response.ok) return { error: unavailable };
    const forecast = weather.parse(await response.json());
    const { place, temperatureC, condition } = forecast;
    return {
      forecast,
      text: `Near ${place} · ${temperatureC} °C · ${condition}`,
    };
  } catch {
    return { error: unavailable };
  }
}
