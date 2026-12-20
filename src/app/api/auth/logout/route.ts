import { NextResponse } from "next/server";
import { clearedSessionCookie, readCookie, verifySession } from "@/lib/auth/session";
import { getUser, revokeSessions } from "@/lib/auth/users";

/** Signing out ends ALL of this user's sessions (their other browsers too), so a copied cookie can't outlive the sign-out. */
export async function POST(req: Request) {
  try {
    const s = await verifySession(readCookie(req.headers.get("cookie")));
    if (s) {
      const u = await getUser(s.uid);
      if (u && (s.v ?? 0) === u.sessionVersion) await revokeSessions(u.id); // only for a cookie that is still valid
    }
  } catch {
    /* even if revocation fails, still clear this browser's cookie */
  }
  const res = NextResponse.json({ ok: true });
  res.headers.append("Set-Cookie", clearedSessionCookie());
  return res;
}
