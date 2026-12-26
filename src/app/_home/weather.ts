import { z } from "zod";

const weather = z.object({
  place: z.string().trim().min(1).max(100),
  temperatureC: z.number(),
  condition: z.string().trim().min(1).max(80),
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
