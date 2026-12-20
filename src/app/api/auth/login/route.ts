import { NextResponse } from "next/server";
import { fail } from "@/lib/api";
import { clientIp } from "@/lib/auth/client-ip";
import { ROLE_PERMISSIONS } from "@/lib/auth/permissions";
import { sessionCookie, signSession } from "@/lib/auth/session";
import { login } from "@/lib/auth/users";
import { logEvent } from "@/lib/log";

// Per-instance throttle on top of the per-account limits. Only used when the host gives a trustworthy client address (see client-ip.ts).
const hits = new Map<string, { n: number; t: number }>();
const WINDOW_MS = 10 * 60_000;
const MAX_PER_IP = 30;
const MAX_TRACKED = 5_000;

export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    if (ip) {
      const now = Date.now();
      if (hits.size > MAX_TRACKED) {
        for (const [k, v] of hits) if (now - v.t > WINDOW_MS) hits.delete(k);
        if (hits.size > MAX_TRACKED) hits.clear(); // under a flood, forget rather than grow
      }
      const h = hits.get(ip);
      if (h && now - h.t < WINDOW_MS && h.n >= MAX_PER_IP) return fail("Too many attempts from this network. Try again later.", 429);
      hits.set(ip, h && now - h.t < WINDOW_MS ? { n: h.n + 1, t: h.t } : { n: 1, t: now });
    }

    let body: { username?: string; password?: string };
    try {
      body = await req.json();
    } catch {
      return fail("Invalid request");
    }
    if (!body.username || !body.password) return fail("Enter your username and password");
    const r = await login(String(body.username), String(body.password), ip);
    if (!r.ok) return fail(r.message, r.status ?? 401);
    const res = NextResponse.json({ user: r.user, permissions: ROLE_PERMISSIONS[r.user.role] });
    res.headers.append("Set-Cookie", sessionCookie(await signSession(r.user.id, r.user.sessionVersion)));
    return res;
  } catch (e) {
    // Unauthenticated callers never see internal error text (database names, missing tables...); it goes to the log.
    await logEvent("error", "system", `Sign-in failed: ${e instanceof Error ? e.message : String(e)}`).catch(() => {});
    return fail("Sign-in is unavailable right now. Please try again shortly.", 503);
  }
}
