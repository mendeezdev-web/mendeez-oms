/**
 * Tiny table store over Supabase (PostgREST). Supabase is required: there is no in-memory fallback.
 * Tables are defined in supabase/migrations/0001_init.sql. Rows use snake_case column names as in SQL.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env, missingEnv } from "./env";
import { emitChange } from "./live";

export type Row = Record<string, any>;
export interface ListOpts {
  eq?: Row;
  neq?: Row;
  in?: Record<string, any[]>;
  /** column ilike %text% on any of these columns */
  search?: { columns: string[]; text: string };
  order?: { column: string; ascending?: boolean };
  /** Tie-breaker when `order` has equal values. Always set it (e.g. on `id`) when paging with offset, or rows can repeat or vanish between pages. */
  then?: { column: string; ascending?: boolean };
  /** Columns to fetch (comma separated). Default: all. Use for wide tables when you only need a few fields. */
  columns?: string;
  limit?: number;
  offset?: number;
}
export interface Store {
  list<T = Row>(table: string, opts?: ListOpts): Promise<T[]>;
  count(table: string, opts?: ListOpts): Promise<number>;
  get<T = Row>(table: string, match: Row): Promise<T | null>;
  insert<T = Row>(table: string, rows: Row | Row[]): Promise<T[]>;
  /** Upsert on the given conflict columns (comma separated). */
  upsert<T = Row>(table: string, rows: Row | Row[], onConflict: string): Promise<T[]>;
  update<T = Row>(table: string, match: Row, patch: Row): Promise<T[]>;
  remove(table: string, match: Row): Promise<void>;
}

class SupabaseStore implements Store {
  constructor(private db: SupabaseClient) {}
  private apply(q: any, o: ListOpts = {}) {
    for (const [k, v] of Object.entries(o.eq ?? {})) q = q.eq(k, v);
    for (const [k, v] of Object.entries(o.neq ?? {})) q = q.neq(k, v);
    for (const [k, v] of Object.entries(o.in ?? {})) q = q.in(k, v);
    if (o.search) q = q.or(o.search.columns.map((c) => `${c}.ilike.%${o.search!.text.replace(/[,()]/g, " ")}%`).join(","));
    if (o.order) q = q.order(o.order.column, { ascending: o.order.ascending ?? true });
    if (o.order && o.then) q = q.order(o.then.column, { ascending: o.then.ascending ?? true });
    if (o.limit !== undefined) {
      const from = o.offset ?? 0;
      q = q.range(from, from + Math.max(o.limit, 1) - 1);
    } else if (o.offset) {
      q = q.range(o.offset, o.offset + 999_999); // offset alone: everything from there (the server still caps one response)
    }
    return q;
  }
  private unwrap<T>(res: { data: any; error: any }): T {
    if (res.error) throw new Error(`Supabase: ${res.error.message}`);
    return res.data as T;
  }
  async list<T>(table: string, o?: ListOpts) {
    if (o?.limit === 0) return [];
    return this.unwrap<T[]>(await this.apply(this.db.from(table).select(o?.columns ?? "*"), o));
  }
  async count(table: string, o?: ListOpts) {
    const res: any = await this.apply(this.db.from(table).select("*", { count: "exact", head: true }), { ...o, limit: undefined, order: undefined });
    if (res.error) throw new Error(`Supabase: ${res.error.message}`);
    return res.count ?? 0;
  }
  async get<T>(table: string, match: Row) {
    return this.unwrap<T | null>(await this.db.from(table).select("*").match(match).maybeSingle());
  }
  async insert<T>(table: string, rows: Row | Row[]) {
    return this.unwrap<T[]>(await this.db.from(table).insert(rows).select());
  }
  async upsert<T>(table: string, rows: Row | Row[], onConflict: string) {
    return this.unwrap<T[]>(await this.db.from(table).upsert(rows, { onConflict }).select());
  }
  async update<T>(table: string, match: Row, patch: Row) {
    return this.unwrap<T[]>(await this.db.from(table).update(patch).match(match).select());
  }
  async remove(table: string, match: Row) {
    this.unwrap(await this.db.from(table).delete().match(match));
  }
}

/** Emits a live-change event after every write so open pages refresh instantly (see lib/live.ts). */
class EmittingStore implements Store {
  constructor(private inner: Store) {}
  list<T = Row>(table: string, o?: ListOpts) { return this.inner.list<T>(table, o); }
  count(table: string, o?: ListOpts) { return this.inner.count(table, o); }
  get<T = Row>(table: string, match: Row) { return this.inner.get<T>(table, match); }
  async insert<T = Row>(table: string, rows: Row | Row[]) { const r = await this.inner.insert<T>(table, rows); emitChange(table, "insert"); return r; }
  async upsert<T = Row>(table: string, rows: Row | Row[], onConflict: string) { const r = await this.inner.upsert<T>(table, rows, onConflict); emitChange(table, "upsert"); return r; }
  async update<T = Row>(table: string, match: Row, patch: Row) { const r = await this.inner.update<T>(table, match, patch); emitChange(table, "update", match.id); return r; }
  async remove(table: string, match: Row) { await this.inner.remove(table, match); emitChange(table, "delete", match.id); }
}

const g = globalThis as unknown as { __store?: Store };
export function getStore(): Store {
  if (!g.__store) {
    const missing = missingEnv("supabase");
    if (missing.length) throw new Error(`Supabase is not configured. Set: ${missing.join(", ")}`);
    g.__store = new EmittingStore(new SupabaseStore(createClient(env("SUPABASE_URL")!, env("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } })));
  }
  return g.__store;
}
