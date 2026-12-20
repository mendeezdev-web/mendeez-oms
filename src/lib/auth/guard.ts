/** Route-handler helpers: get the signed-in user and check permissions. proxy.ts already gates by path; handlers re-check for sensitive work. */
import { fail } from "../api";
import { readCookie, verifySession } from "./session";
import { can, type Permission } from "./permissions";
import { getUserCached, type User } from "./users";

/** Cookie token -> active user whose session_version still matches (password changes revoke older cookies). */
export async function userFromToken(token: string | undefined | null): Promise<User | null> {
  const s = await verifySession(token);
  if (!s) return null;
  let u = await getUserCached(s.uid);
  // A cookie newer than the cached user (password just changed, possibly in another bundle's cache): re-read once.
  if (u && (s.v ?? 0) > u.sessionVersion) u = await getUserCached(s.uid, 0, true);
  return u && u.active && (s.v ?? 0) === u.sessionVersion ? u : null;
}

export async function currentUser(req: Request): Promise<User | null> {
  return userFromToken(readCookie(req.headers.get("cookie")));
}

/** Returns the user, or a Response (401/403) to return immediately. */
export async function requirePermission(req: Request, perm: Permission | null): Promise<User | Response> {
  const u = await currentUser(req);
  if (!u) return fail("Not signed in", 401);
  if (perm && !can(u.role, perm)) return fail("You don't have permission to do that", 403);
  return u;
}
export const isResponse = (x: unknown): x is Response => x instanceof Response;
