/**
 * Mutual exclusion through the `locks` table: the primary key makes "insert" atomic, so exactly one caller wins.
 * Expired locks (crashed holder) are taken over. Use for short critical sections around external side effects.
 */
import { getStore } from "./store";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function tryAcquire(key: string, ttlMs: number): Promise<boolean> {
  const store = getStore();
  const row = { key, expires_at: new Date(Date.now() + ttlMs).toISOString() };
  try {
    await store.insert("locks", row);
    return true;
  } catch (e) {
    const held = await store.get<{ expires_at: string }>("locks", { key });
    if (!held) throw e; // not contention: a real database error
    if (new Date(held.expires_at).getTime() < Date.now()) {
      await store.remove("locks", { key, expires_at: held.expires_at }); // only removes the exact expired lock we saw
      try {
        await store.insert("locks", row);
        return true;
      } catch {
        return false; // someone else took it first
      }
    }
    return false;
  }
}

/** Runs fn while holding `key`. Returns {busy:true} if the lock stays taken for `waitMs` (default: don't wait). */
export async function withLock<T>(key: string, ttlMs: number, fn: () => Promise<T>, waitMs = 0): Promise<{ busy: false; value: T } | { busy: true }> {
  const until = Date.now() + waitMs;
  let got = await tryAcquire(key, ttlMs);
  while (!got && Date.now() < until) {
    await sleep(150);
    got = await tryAcquire(key, ttlMs);
  }
  if (!got) return { busy: true };
  try {
    return { busy: false, value: await fn() };
  } finally {
    await getStore().remove("locks", { key }).catch(() => {});
  }
}
