import "server-only";
import { getVercelOidcTokenSync } from "@vercel/oidc";

export const ANSWER_MODEL = "deepseek/deepseek-v4.1-flash";

export function isAiEnabled(): boolean {
  if (process.env.DEEPSEEK_PUBLIC_ENABLED !== "true") return false;
  // Gateway prefers a static key over project OIDC. Only allow one locally.
  if (process.env.AI_GATEWAY_API_KEY)
    return !process.env.VERCEL_ENV || process.env.VERCEL_ENV === "development";
  try {
    return Boolean(getVercelOidcTokenSync());
  } catch {
    return false;
  }
}
