import { NextResponse } from "next/server";
import { fail, guard } from "@/lib/api";
import { isResponse, requirePermission } from "@/lib/auth/guard";
import { generatePassword } from "@/lib/auth/password";
import { isRole } from "@/lib/auth/permissions";
import { sessionCookie, signSession } from "@/lib/auth/session";
import { getUser, otherActiveAdmins, updateUser } from "@/lib/auth/users";
import { logEvent } from "@/lib/log";

type Ctx = { params: Promise<{ id: string }> };

/** PATCH { name?, role?, active?, resetPassword? } — resetPassword returns a new generated password once. */
export async function PATCH(req: Request, { params }: Ctx) {
  return guard("system", async () => {
    const me = await requirePermission(req, "users.manage");
    if (isResponse(me)) return me;
    const { id } = await params;
    const target = await getUser(id);
    if (!target) return fail("User not found", 404);
    const b = (await req.json().catch(() => ({}))) as { name?: string; role?: string; active?: boolean; resetPassword?: boolean };

    if (b.role !== undefined && !isRole(b.role)) return fail("Choose a valid role");
    const demoting = b.role !== undefined && b.role !== "admin" && target.role === "admin";
    const disabling = b.active === false && target.active;
    if (id === me.id && (b.active === false || demoting)) return fail("You can't disable or demote your own account");
    if (target.role === "admin" && (demoting || disabling) && (await otherActiveAdmins(id)) === 0) return fail("At least one active admin is required");

    const password = b.resetPassword ? generatePassword() : undefined;
    const user = await updateUser(id, { name: b.name, role: b.role as never, active: b.active, password });
    await logEvent("info", "system", `User '${user.username}' updated by ${me.username}: ${[b.role && `role→${b.role}`, b.active !== undefined && (b.active ? "enabled" : "disabled"), b.resetPassword && "password reset"].filter(Boolean).join(", ") || "details"}`);
    const res = NextResponse.json({ user, password });
    // Resetting your OWN password bumps your session version; re-issue the cookie so this browser isn't signed out mid-click.
    if (id === me.id && password) res.headers.append("Set-Cookie", sessionCookie(await signSession(user.id, user.sessionVersion)));
    return res;
  });
}
