/**
 * Live-update bus (server). Writes through the store call emitChange(); /api/live streams those events to browsers (SSE).
 * With Supabase configured, /api/live ALSO subscribes to Supabase Realtime so changes made by other server instances
 * (webhooks, cron, other users) arrive too. Events carry only {table, op, id} — pages refetch through the normal,
 * permission-checked API routes, so no data leaks through the stream.
 */
import type { Permission } from "./auth/permissions";

export const LIVE_TABLES = ["orders", "order_events", "sync_runs", "system_logs"] as const;
export type LiveTable = (typeof LIVE_TABLES)[number];
export interface LiveEvent {
  table: LiveTable;
  op: string;
  id?: string;
}
/** Permission needed to receive a table's events. */
export const LIVE_PERMISSION: Record<LiveTable, Permission> = {
  orders: "orders.view",
  order_events: "orders.view",
  sync_runs: "inventory.view",
  system_logs: "logs.view",
};

type Listener = (e: LiveEvent) => void;
const g = globalThis as unknown as { __liveListeners?: Set<Listener> };
const listeners = () => (g.__liveListeners ??= new Set<Listener>());

export function emitChange(table: string, op: string, id?: unknown) {
  if (!(LIVE_TABLES as readonly string[]).includes(table)) return;
  const e: LiveEvent = { table: table as LiveTable, op, id: id === undefined ? undefined : String(id) };
  for (const l of listeners()) {
    try {
      l(e);
    } catch {
      /* a dead stream must never break a write */
    }
  }
}
export function onChange(l: Listener): () => void {
  listeners().add(l);
  return () => listeners().delete(l);
}
