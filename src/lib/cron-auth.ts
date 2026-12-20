import { env, isMock } from "./env";

/** Constant-time string compare (no early exit on the first differing character). */
export function safeEqual(a: string, b: string): boolean {
  const n = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/** Bearer-secret check shared by every /api/cron/* route. Without CRON_SECRET it is only open in demo mode. */
export function cronAuthorised(req: Request): boolean {
  const secret = env("CRON_SECRET");
  if (!secret) return isMock("shopify");
  return safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`);
}
