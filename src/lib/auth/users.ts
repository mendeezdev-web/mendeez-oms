/** User store (table `users`). Passwords are only ever stored as PBKDF2 hashes. */
import { env } from "../env";
import { logEvent } from "../log";
import { clearAttempts, releaseAttempt, reserveAttempt, WINDOW_MINUTES } from "./attempts";
import { getStore } from "../store";
import { generatePassword, hashPassword, verifyPassword } from "./password";
import { isRole, type Role } from "./permissions";

export interface User {
  id: string;
  username: string;
  name: string;
  role: Role;
  active: boolean;
  sessionVersion: number;
  lastLoginAt?: string;
  createdAt: string;
}
interface Row {
  id: string;
  username: string;
  name: string;
  role: string;
  password_hash: string;
  active: boolean;
  session_version?: number;
  last_login_at: string | null;
  created_at: string;
}
const toUser = (r: Row): User => ({
  id: r.id,
  username: r.username,
  name: r.name,
  role: isRole(r.role) ? r.role : "viewer",
  active: r.active,
  sessionVersion: r.session_version ?? 0,
  lastLoginAt: r.last_login_at ?? undefined,
  createdAt: r.created_at,
});

/** Lockout is per (account, network): 6th wrong password from one network is refused for 15 minutes. It never locks the real
 *  user out from somewhere else. If one account is being guessed from MANY networks (more than MAX_FAILED_ACCOUNT failures
 *  in the window), every attempt is slowed down and a warning is logged, but the correct password still works. */
export const MAX_FAILED_PER_IP = 5;
export const MAX_FAILED_ACCOUNT = 30;
const SLOW_MODE_MS = 1500;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const g = globalThis as unknown as { __authSeeded?: Promise<void> | null };
/** First use on an empty table: create the accounts listed in AUTH_SEED_USERS (JSON: [{u,r,p,n}]). Remove that variable afterwards. */
function ensureSeeded() {
  g.__authSeeded ??= (async () => {
    const store = getStore();
    if ((await store.count("users")) > 0) return;
    const raw = env("AUTH_SEED_USERS");
    if (!raw) return;
    let list: { u: string; r: string; p: string; n?: string }[] = [];
    try {
      list = JSON.parse(raw);
    } catch {
      await logEvent("error", "system", "AUTH_SEED_USERS is not valid JSON; no users were created");
      return;
    }
    for (const s of list) {
      if (!s.u || !s.p || !isRole(s.r)) continue;
      await store.insert("users", {
        id: crypto.randomUUID(),
        username: s.u.toLowerCase(),
        name: s.n || s.u,
        role: s.r,
        password_hash: await hashPassword(s.p),
        active: true,
        session_version: 0,
        last_login_at: null,
        created_at: new Date().toISOString(),
      });
    }
    await logEvent("info", "system", `Seeded ${list.length} user account(s) from AUTH_SEED_USERS`);
  })().catch((e) => {
    g.__authSeeded = null;
    throw e;
  });
  return g.__authSeeded;
}

export async function listUsers(): Promise<User[]> {
  await ensureSeeded();
  return (await getStore().list<Row>("users", { order: { column: "created_at", ascending: true } })).map(toUser);
}
export async function getUser(id: string): Promise<User | null> {
  await ensureSeeded();
  const r = await getStore().get<Row>("users", { id });
  return r ? toUser(r) : null;
}

// Short cache so the proxy can check "still active + current role" without a DB hit on every request.
// The proxy and the route handlers may each hold their own copy, so dropUserCache can't be relied on across them:
// keep the TTL short (it bounds how long a revoked/disabled session can keep working) and let callers pass
// `fresh` to skip the cache when the cookie disagrees with what is cached.
const cache = new Map<string, { at: number; user: User | null }>();
export async function getUserCached(id: string, ttlMs = 5_000, fresh = false): Promise<User | null> {
  const hit = cache.get(id);
  if (!fresh && hit && Date.now() - hit.at < ttlMs) return hit.user;
  const user = await getUser(id);
  cache.set(id, { at: Date.now(), user });
  return user;
}
export const dropUserCache = (id: string) => cache.delete(id);

export type LoginResult = { ok: true; user: User } | { ok: false; message: string; status?: number };
export async function login(usernameRaw: string, password: string, ip: string | null): Promise<LoginResult> {
  await ensureSeeded();
  const store = getStore();
  const username = usernameRaw.trim().toLowerCase();
  const row = await store.get<Row>("users", { username });

  // Unknown usernames are tracked and blocked exactly like real ones, with the same message and timing: nothing reveals which accounts exist.
  const a = await reserveAttempt(username, ip, { max: MAX_FAILED_PER_IP, wholeKey: false });
  if (a.blocked) return { ok: false, status: 429, message: `Too many failed attempts from this network. Try again in ${a.minutes} minute${a.minutes === 1 ? "" : "s"}.` };
  if (a.total > MAX_FAILED_ACCOUNT) {
    await logEvent("warn", "system", `Sign-in guessing against '${username}' from many networks (${a.total} failures in ${WINDOW_MINUTES} min); slowing attempts down`);
    await sleep(SLOW_MODE_MS);
  }

  const good = row ? await verifyPassword(password, row.password_hash) : (await hashPassword(password), false); // unknown user: same work, equal timing
  if (!row || !good) {
    if (row) await logEvent("warn", "system", `Failed login for '${username}'${ip ? ` from ${ip}` : ""}`);
    return { ok: false, message: "Incorrect username or password", status: 401 }; // the reservation stays: it IS the failure record
  }
  await releaseAttempt(a.id);
  if (!row.active) return { ok: false, message: "This account is disabled. Ask an admin.", status: 401 };
  await clearAttempts(username, ip, false);
  const at = new Date().toISOString();
  await store.update("users", { id: row.id }, { last_login_at: at });
  await logEvent("info", "system", `Login: ${username} (${row.role})`);
  return { ok: true, user: toUser({ ...row, last_login_at: at }) };
}

export async function createUser(input: { username: string; name: string; role: Role; password: string }): Promise<User> {
  await ensureSeeded();
  const username = input.username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) throw new Error("Username must be 3-32 characters: letters, numbers, dot, dash, underscore");
  if (await getStore().get("users", { username })) throw new Error(`Username '${username}' is already taken`);
  const [row] = await getStore().insert<Row>("users", {
    id: crypto.randomUUID(),
    username,
    name: input.name.trim() || username,
    role: input.role,
    password_hash: await hashPassword(input.password),
    active: true,
    session_version: 0,
    last_login_at: null,
    created_at: new Date().toISOString(),
  });
  return toUser(row);
}

/** Moves session_version up by one, only if nobody else changed it meanwhile (compare-and-set), so concurrent resets can't both write the same number. */
async function updateWithBump(id: string, patch: Record<string, unknown>): Promise<Row> {
  const store = getStore();
  for (let i = 0; i < 8; i++) {
    const cur = await store.get<Row>("users", { id });
    if (!cur) throw new Error("User not found");
    const v = cur.session_version ?? 0;
    const [r] = await store.update<Row>("users", { id, session_version: v }, { ...patch, session_version: v + 1 });
    if (r) return r;
  }
  throw new Error("Could not update the user right now; try again");
}

export async function updateUser(id: string, patch: { name?: string; role?: Role; active?: boolean; password?: string }): Promise<User> {
  const row: Record<string, unknown> = {};
  if (patch.name !== undefined) row.name = patch.name.trim();
  if (patch.role !== undefined) row.role = patch.role;
  if (patch.active !== undefined) row.active = patch.active;
  let r: Row | undefined;
  if (patch.password !== undefined) {
    row.password_hash = await hashPassword(patch.password);
    r = await updateWithBump(id, row); // signs the user out everywhere, including a thief's stolen cookie
    await clearAttempts(r.username, null, true);
    await clearAttempts(`pw:${r.username}`, null, true);
  } else {
    [r] = await getStore().update<Row>("users", { id }, row);
  }
  if (!r) throw new Error("User not found");
  dropUserCache(id);
  return toUser(r);
}

/** Ends every session of this user (used by sign-out). */
export async function revokeSessions(id: string): Promise<void> {
  await updateWithBump(id, {});
  dropUserCache(id);
}

/**
 * Used by change-password: verifies the current password, with a limit (5 wrong guesses per 15 minutes per account, from any
 * network) so a stolen session can't be used to guess the real password.
 */
export async function checkPassword(id: string, password: string): Promise<{ ok: true } | { ok: false; message: string; status: number }> {
  const row = await getStore().get<Row>("users", { id });
  if (!row) return { ok: false, message: "User not found", status: 404 };
  const key = `pw:${row.username}`;
  const a = await reserveAttempt(key, null, { max: MAX_FAILED_PER_IP, wholeKey: true });
  if (a.blocked) return { ok: false, status: 429, message: `Too many wrong current-password attempts. Try again in ${a.minutes} minute${a.minutes === 1 ? "" : "s"}.` };
  if (!(await verifyPassword(password, row.password_hash))) return { ok: false, message: "Current password is incorrect", status: 400 };
  await clearAttempts(key, null, true);
  return { ok: true };
}
/** Active admins remaining if `id` were removed/disabled/demoted — prevents locking everyone out. */
export async function otherActiveAdmins(id: string): Promise<number> {
  return (await listUsers()).filter((u) => u.id !== id && u.role === "admin" && u.active).length;
}
export { generatePassword };
