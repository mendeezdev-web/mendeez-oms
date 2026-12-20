import { NextResponse } from "next/server";
import { fail, guard } from "@/lib/api";
import { sessionCookie, signSession } from "@/lib/auth/session";
import { isResponse, requirePermission } from "@/lib/auth/guard";
import { checkPassword, updateUser } from "@/lib/auth/users";
import { passwordProblem } from "@/lib/auth/password";
import { logEvent } from "@/lib/log";

export async function POST(req: Request) {
  return guard("system", async () => {
    const me = await requirePermission(req, null);
    if (isResponse(me)) return me;
    const { current, next } = (await req.json().catch(() => ({}))) as { current?: string; next?: string };
    if (!current || !next) return fail("Enter your current and new password");
    const check = await checkPassword(me.id, current);
    if (!check.ok) return fail(check.message, check.status);
    const problem = passwordProblem(next);
    if (problem) return fail(problem);
    if (next === current) return fail("New password must be different");
    const updated = await updateUser(me.id, { password: next }); // bumps session_version (compare-and-set): every other session of this user ends
    await logEvent("info", "system", `Password changed by ${me.username}`);
    const res = NextResponse.json({ ok: true });
    res.headers.append("Set-Cookie", sessionCookie(await signSession(updated.id, updated.sessionVersion))); // keep THIS browser signed in
    return res;
  });
}
