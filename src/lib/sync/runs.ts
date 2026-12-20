/**
 * Persistence of sync runs in the `sync_runs` table (supabase/migrations/0001_init.sql).
 *
 * ROW SIZE: `plan` holds one compact [inventoryItemId, quantity] tuple per changed variant. 13k changes with the
 * Shopify GID prefix stripped is ~350 KB of jsonb – fine for a Postgres row / PostgREST body. It is written once
 * (end of the plan phase), never rewritten by slice commits (they only patch cursor/counters), and set to NULL when
 * the run finishes so the listing endpoints (`select *`) never drag plans around. `unmatched` is kept only on the
 * latest completed run for the same reason.
 *
 * The table has no "last progress" column, so run meta lives inside the `totals` jsonb (see RunMeta). Phase is
 * encoded in `cursor`: -1 = plan phase not done yet, >=0 = apply phase position.
 */
import { getStore } from "@/lib/store";
import type { SyncSummary } from "@/lib/types";
import type { LocationTotal, SyncPhase, SyncRunView } from "./types";
import { RUN_LIST_LIMIT, STALE_RUN_MS } from "./constants";

export const TABLE = "sync_runs";
export const PLAN_CURSOR = -1;
const GID_PREFIX = "gid://shopify/InventoryItem/";

export interface RunMeta {
  shopifyUnits?: number;
  gtechUnits?: number;
  targetUnits?: number;
  noBarcode?: number;
  noGtechMatch?: number;
  locations?: LocationTotal[];
  /** inventory ids in `plan` have GID_PREFIX stripped */
  idPrefix?: string;
  lastProgressAt?: string;
  leaseUntil?: string | null;
  failedLocations?: string[];
  errorSamples?: string[];
  consecutiveFailures?: number;
}
export interface RunRow {
  run_id: string;
  started_at: string;
  finished_at: string | null;
  status: SyncSummary["status"];
  trigger: SyncSummary["trigger"];
  updated: number;
  set_to_zero: number;
  unchanged: number;
  skipped: number;
  errors: number;
  total_variants: number;
  processed: number;
  message: string | null;
  cursor: number;
  plan: [string, number][] | null;
  unmatched: [string, number][] | null;
  totals: RunMeta | null;
}

export function encodePlan(items: { inventoryItemId: string; quantity: number }[]): { plan: [string, number][]; idPrefix?: string } {
  const strip = items.length > 0 && items.every((i) => i.inventoryItemId.startsWith(GID_PREFIX));
  return {
    plan: items.map((i) => [strip ? i.inventoryItemId.slice(GID_PREFIX.length) : i.inventoryItemId, i.quantity] as [string, number]),
    idPrefix: strip ? GID_PREFIX : undefined,
  };
}
export function decodePlan(row: RunRow): { inventoryItemId: string; quantity: number }[] {
  const prefix = row.totals?.idPrefix ?? "";
  return (row.plan ?? []).map(([id, q]) => ({ inventoryItemId: prefix + id, quantity: q }));
}

export const nowIso = () => new Date().toISOString();

export function lastProgress(row: RunRow): number {
  return Date.parse(row.totals?.lastProgressAt ?? row.started_at) || 0;
}
export function isStale(row: RunRow): boolean {
  return row.status === "running" && Date.now() - lastProgress(row) > STALE_RUN_MS;
}

export function phaseOf(row: RunRow): SyncPhase {
  if (row.status !== "running") return "done";
  return row.cursor < 0 ? "plan" : "apply";
}

export function toView(row: RunRow): SyncRunView {
  const m = row.totals ?? {};
  return {
    runId: row.run_id,
    startedAt: row.started_at,
    finishedAt: row.finished_at ?? undefined,
    status: row.status,
    trigger: row.trigger,
    updated: row.updated,
    setToZero: row.set_to_zero,
    unchanged: row.unchanged,
    skipped: row.skipped,
    errors: row.errors,
    totalVariants: row.total_variants,
    processed: row.processed,
    message: row.message ?? undefined,
    phase: phaseOf(row),
    plannedChanges: row.plan ? row.plan.length : row.updated + row.set_to_zero,
    cursor: Math.max(0, row.cursor),
    failedLocations: m.failedLocations,
    errorSamples: m.errorSamples,
  };
}

export async function getRun(runId: string): Promise<RunRow | null> {
  return getStore().get<RunRow>(TABLE, { run_id: runId });
}
export async function listRuns(limit = RUN_LIST_LIMIT): Promise<RunRow[]> {
  return getStore().list<RunRow>(TABLE, { order: { column: "started_at", ascending: false }, limit });
}
export async function createRun(trigger: SyncSummary["trigger"]): Promise<RunRow> {
  const now = nowIso();
  const row: RunRow = {
    run_id: crypto.randomUUID(),
    started_at: now,
    finished_at: null,
    status: "running",
    trigger,
    updated: 0,
    set_to_zero: 0,
    unchanged: 0,
    skipped: 0,
    errors: 0,
    total_variants: 0,
    processed: 0,
    message: "Starting…",
    cursor: PLAN_CURSOR,
    plan: null,
    unmatched: null,
    totals: { lastProgressAt: now },
  };
  const [saved] = await getStore().insert<RunRow>(TABLE, row);
  return saved ?? row;
}
/** Unconditional patch (use only when this invocation owns the run). */
export async function patchRun(runId: string, patch: Partial<RunRow>): Promise<RunRow | null> {
  const [r] = await getStore().update<RunRow>(TABLE, { run_id: runId }, patch);
  return r ?? null;
}
/** Compare-and-set on the cursor: returns null if another invocation already advanced the run. */
export async function patchRunIfCursor(runId: string, cursor: number, patch: Partial<RunRow>): Promise<RunRow | null> {
  const [r] = await getStore().update<RunRow>(TABLE, { run_id: runId, cursor }, patch);
  return r ?? null;
}

export async function failRun(row: RunRow, message: string, extra: { failedLocations?: string[]; errors?: number } = {}): Promise<RunRow> {
  const totals: RunMeta = { ...(row.totals ?? {}), lastProgressAt: nowIso(), leaseUntil: null };
  if (extra.failedLocations) totals.failedLocations = extra.failedLocations;
  const r = await patchRun(row.run_id, {
    status: "failed",
    finished_at: nowIso(),
    message: message.slice(0, 1500),
    plan: null,
    errors: row.errors + (extra.errors ?? 0),
    totals,
  });
  return r ?? { ...row, status: "failed", message, totals };
}

/** Free the (large) `unmatched` list of older runs; only the newest completed run keeps it. */
export async function pruneOldUnmatched(keepRunId: string) {
  const rows = await listRuns(25);
  for (const r of rows) if (r.run_id !== keepRunId && r.unmatched) await patchRun(r.run_id, { unmatched: null });
}
