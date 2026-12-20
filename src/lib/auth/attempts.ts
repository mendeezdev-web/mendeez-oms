/**
 * Failed-attempt tracking for sign-in and password change (table `login_failures`).
 *
 * "Reserve first": an attempt writes its row BEFORE the password is checked, then counts the rows. Each concurrent attempt
 * gets its own place in line, so a burst of parallel guesses can't all read the same count and slip past the limit - and no
 * lock is needed, so nobody can keep a real user out by holding one.
 */
import { getStore } from "../store";

export const WINDOW_MINUTES = 15;
const WINDOW_MS = WINDOW_MINUTES * 60_000;

interface FailureRow {
  id: string;
  username: string;
  ip: string;
  at: string;
}
export interface Attempt {
  id: string;
  /** Over the limit: don't check the password. The reservation has already been dropped. */
  blocked: boolean;
  /** When blocked: minutes until another try is allowed. */
  minutes: number;
  /** Recent failures recorded for this key from anywhere, including this attempt. */
  total: number;
}

/**
 * @param key     what is being protected: a username, or "pw:<username>" for password changes
 * @param ip      the client's network address, or null when the host gives no trustworthy one (then no per-network block applies)
 * @param wholeKey count every network together (for password change, where the caller is already signed in)
 */
export async function reserveAttempt(key: string, ip: string | null, o: { max: number; wholeKey: boolean }): Promise<Attempt> {
  const store = getStore();
  const id = crypto.randomUUID();
  const now = Date.now();
  await store.insert("login_failures", { id, username: key, ip: ip ?? "", at: new Date(now).toISOString() });
  const all = (await store.list<FailureRow>("login_failures", { eq: { username: key }, order: { column: "at", ascending: false }, then: { column: "id" }, limit: 200 })).filter(
    (f) => now - new Date(f.at).getTime() < WINDOW_MS,
  );
  const scope = o.wholeKey ? all : ip ? all.filter((f) => f.ip === ip) : [];
  void prune(key, now);
  if (scope.length <= o.max) return { id, blocked: false, minutes: 0, total: all.length };

  await store.remove("login_failures", { id }); // blocked tries don't extend the block
  const edge = scope[o.max]; // once this one ages out, one more try fits
  const minutes = Math.max(1, Math.ceil((new Date(edge.at).getTime() + WINDOW_MS - now) / 60_000));
  return { id, blocked: true, minutes, total: all.length };
}

export async function releaseAttempt(id: string) {
  await getStore().remove("login_failures", { id });
}

/** After a success: forget this client's failures (or all of them for the key). */
export async function clearAttempts(key: string, ip: string | null, wholeKey: boolean) {
  await getStore().remove("login_failures", wholeKey ? { username: key } : { username: key, ip: ip ?? "" });
}

/** Drop rows that aged out of the window so the table doesn't grow. (cron.sql.template also deletes old rows for keys nobody revisits.) */
async function prune(key: string, now: number) {
  try {
    const store = getStore();
    const old = await store.list<FailureRow>("login_failures", { eq: { username: key }, order: { column: "at", ascending: true }, then: { column: "id" }, limit: 20 });
    for (const f of old) if (now - new Date(f.at).getTime() >= WINDOW_MS) await store.remove("login_failures", { id: f.id });
  } catch {
    /* housekeeping only */
  }
}
