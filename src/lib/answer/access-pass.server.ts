import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { ACCESS_TTL_SECONDS } from "./contract";

export const ACCESS_COOKIE = "simweb_answer_access";
export { ACCESS_TTL_SECONDS };

export function isSameOriginPost(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  return (
    request.headers.get("origin") === new URL(request.url).origin &&
    (site === null || site === "same-origin")
  );
}

export function assessRisk(
  request: Request,
): "reused" | "challenged" | "skipped" {
  const pass = readCookie(request, ACCESS_COOKIE);
  if (pass !== undefined)
    return verifyAccessPass(pass, new URL(request.url).hostname)
      ? "reused"
      : "challenged";
  return request.headers.has("sec-fetch-site") ? "skipped" : "challenged";
}

type AccessClaims = { v: 1; host: string; exp: number };

function signature(value: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`simweb-answer-access:v1:${value}`)
    .digest("base64url");
}

function secret(): string | undefined {
  return process.env.TURNSTILE_SECRET_KEY || undefined;
}

export function issueAccessPass(
  hostname: string,
  now = Date.now(),
): string | undefined {
  const key = secret();
  if (!key) return undefined;
  const claims: AccessClaims = {
    v: 1,
    host: hostname,
    exp: Math.floor(now / 1000) + ACCESS_TTL_SECONDS,
  };
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${payload}.${signature(payload, key)}`;
}

export function verifyAccessPass(
  token: string | undefined,
  hostname: string,
  now = Date.now(),
): boolean {
  const key = secret();
  if (!key || !token || token.length > 512) return false;
  const [payload, supplied, extra] = token.split(".");
  if (!payload || !supplied || extra !== undefined) return false;
  const expected = signature(payload, key);
  const suppliedBytes = Buffer.from(supplied);
  const expectedBytes = Buffer.from(expected);
  if (
    suppliedBytes.length !== expectedBytes.length ||
    !timingSafeEqual(suppliedBytes, expectedBytes)
  )
    return false;
  // A valid signature authenticates claims produced by issueAccessPass.
  const claims: AccessClaims = JSON.parse(
    Buffer.from(payload, "base64url").toString(),
  );
  return (
    claims.v === 1 &&
    claims.host === hostname &&
    claims.exp > Math.floor(now / 1000)
  );
}

export function readCookie(request: Request, name: string): string | undefined {
  const cookies = request.headers.get("cookie")?.split(";") ?? [];
  for (const cookie of cookies) {
    const separator = cookie.indexOf("=");
    if (separator < 0 || cookie.slice(0, separator).trim() !== name) continue;
    return cookie.slice(separator + 1).trim();
  }
}

export function accessCookieHeader(value: string, secure: boolean): string {
  return `${ACCESS_COOKIE}=${value}; Path=/api; Max-Age=${ACCESS_TTL_SECONDS}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}
