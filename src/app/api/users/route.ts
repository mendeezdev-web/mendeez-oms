import { fail, guard, json } from "@/lib/api";
import { isResponse, requirePermission } from "@/lib/auth/guard";
import { generatePassword, passwordProblem } from "@/lib/auth/password";
import { isRole } from "@/lib/auth/permissions";
import { createUser, listUsers } from "@/lib/auth/users";
import { logEvent } from "@/lib/log";

export async function GET(req: Request) {
  return guard("system", async () => {
    const me = await requirePermission(req, "users.manage");
    if (isResponse(me)) return me;
    return json({ users: await listUsers() });
  });
}

/** Create a user. Omit `password` to get a generated one back (shown once). */
export async function POST(req: Request) {
  return guard("system", async () => {
    const me = await requirePermission(req, "users.manage");
    if (isResponse(me)) return me;
    const b = (await req.json().catch(() => ({}))) as { username?: string; name?: string; role?: string; password?: string };
    if (!b.username) return fail("Username is required");
    if (!isRole(b.role)) return fail("Choose a valid role");
    const generated = !b.password;
    const password = b.password || generatePassword();
    const problem = passwordProblem(password);
    if (problem) return fail(problem);
    try {
      const user = await createUser({ username: b.username, name: b.name ?? "", role: b.role, password });
      await logEvent("info", "system", `User '${user.username}' (${user.role}) created by ${me.username}`);
      return json({ user, password: generated ? password : undefined }, 201);
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Could not create user");
    }
  });
}
