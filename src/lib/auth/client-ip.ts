import { env } from "../env";

/**
 * The caller's network address, or null if this host can't tell us reliably.
 *
 * Client-supplied headers are spoofable, so only ONE header is trusted: the one your hosting platform sets itself and overwrites
 * on every request. Set CLIENT_IP_HEADER to its name (Vercel is detected automatically: x-vercel-forwarded-for).
 * For a list header such as x-forwarded-for, only the LAST entry (added by your own proxy) is used.
 * Returning null means "no per-network limits" - never a shared bucket, which would let one attacker block everyone.
 */
export function clientIp(req: Request): string | null {
  const name = (env("CLIENT_IP_HEADER") ?? (process.env.VERCEL ? "x-vercel-forwarded-for" : "")).toLowerCase();
  if (!name) return null;
  const parts = (req.headers.get(name) ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const ip = parts[parts.length - 1];
  return ip ? ip.slice(0, 64) : null;
}
