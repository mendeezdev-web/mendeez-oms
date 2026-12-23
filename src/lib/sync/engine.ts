/**
 * Resumable GTECH -> Shopify inventory sync.
 *
 * A run has two phases, persisted in `sync_runs`:
 *   PLAN  (cursor = -1): load all GTECH locations -> list Shopify variants -> diff. Only variants whose quantity
 *                        differs from the target go into `plan`. Aborts the whole run (zero Shopify writes) if any
 *                        location fails.
 *   APPLY (cursor >= 0): `processSlice` writes ONE slice of the plan (<= MAX_BATCHES_PER_SLICE Shopify calls),
 *                        then commits cursor + counters (compare-and-set on the cursor so concurrent invocations
 *                        never double count). Callers loop until `done`.
 */
import { assertLiveActions } from "@/lib/live-actions";
import { shopify } from "@/lib/shopify";
import { SYNC_BUFFER_UNITS } from "@/lib/config";
import { logEvent } from "@/lib/log";
import { withLock } from "@/lib/lock";
import type { SyncSummary } from "@/lib/types";
import {
  MAX_BATCHES_PER_SLICE, SHOPIFY_BATCH_SIZE, SLICE_TIME_BUDGET_MS, MAX_CONSECUTIVE_BATCH_FAILURES, LEASE_MS,
} from "./constants";
import { LocationLoadError, buildSnapshot, errMsg } from "./snapshot";
import {
  PLAN_CURSOR, createRun, decodePlan, encodePlan, failRun, getRun, isStale, listRuns, nowIso, patchRun, patchRunIfCursor,
  pruneOldUnmatched, toView, type RunMeta, type RunRow,
} from "./runs";
import type { RunProgress } from "./types";

type Trigger = Exclude<SyncSummary["trigger"], "dry_run">;

/** Start a new run, or return the fresh running one. Stale running runs are marked failed first. */
export async function startOrResumeRun(trigger: Trigger): Promise<{ run: RunRow; resumed: boolean }> {
  await assertLiveActions();
  // check-then-create must not interleave (cron tick + manual click): only one caller decides at a time
  const r = await withLock("sync:start", 30_000, () => startOrResumeUnlocked(trigger), 10_000);
  if (r.busy) throw new Error("Another sync is starting right now. Try again in a few seconds.");
  return r.value;
}

async function startOrResumeUnlocked(trigger: Trigger): Promise<{ run: RunRow; resumed: boolean }> {
  const recent = await listRuns(10);
  for (const r of recent.filter((x) => x.status === "running")) {
    if (isStale(r)) {
      await failRun(r, "Run abandoned: no progress for over 20 minutes. A new run was started.");
      await logEvent("warn", "sync", `Sync run ${r.run_id} marked failed (stale)`);
    } else return { run: r, resumed: true };
  }
  const run = await createRun(trigger);
  return { run, resumed: false };
}

/** Start/resume + process one slice. This is what POST /api/sync/run does. */
export async function runOneSlice(trigger: Trigger): Promise<RunProgress> {
  const { run } = await startOrResumeRun(trigger);
  return processSlice(run.run_id);
}

/** Cron helper: process several slices within a budget. The next tick resumes if unfinished. */
export async function runSlices(trigger: Trigger, opts: { maxSlices: number; timeBudgetMs: number }): Promise<RunProgress & { slices: number }> {
  const started = Date.now();
  const { run } = await startOrResumeRun(trigger);
  let progress = await processSlice(run.run_id);
  let slices = 1;
  while (!progress.done && slices < opts.maxSlices && Date.now() - started < opts.timeBudgetMs) {
    if (progress.busy) break; // another invocation is working on it
    progress = await processSlice(run.run_id);
    slices++;
  }
  return { ...progress, slices };
}

function describeFinish(row: Pick<RunRow, "updated" | "set_to_zero" | "unchanged" | "skipped" | "errors">, errorSamples?: string[]) {
  let m = `Updated ${row.updated}, set to 0: ${row.set_to_zero}, unchanged ${row.unchanged}, skipped ${row.skipped} (GTECH barcodes with no Shopify match), errors ${row.errors}.`;
  if (row.errors && errorSamples?.length) m += ` First error: ${errorSamples[0]}`;
  return m;
}

export async function processSlice(runId: string): Promise<RunProgress> {
  const row = await getRun(runId);
  if (!row) throw new Error(`Sync run ${runId} not found`);
  if (row.status !== "running") return { summary: toView(row), done: true };

  // soft lease: avoid two invocations working on the same slice (commit is compare-and-set anyway)
  const leaseUntil = Date.parse(row.totals?.leaseUntil ?? "") || 0;
  if (leaseUntil > Date.now()) return { summary: toView(row), done: false, busy: true };
  const leased = await patchRun(runId, { totals: { ...(row.totals ?? {}), leaseUntil: new Date(Date.now() + LEASE_MS).toISOString() } });
  const cur = leased ?? row;

  return cur.cursor < 0 ? planPhase(cur) : applyPhase(cur);
}

// ---------------------------------------------------------------- PLAN
async function planPhase(row: RunRow): Promise<RunProgress> {
  let snap;
  try {
    snap = await buildSnapshot();
  } catch (e) {
    if (e instanceof LocationLoadError) {
      await logEvent("error", "gtech", e.message, { runId: row.run_id, locations: e.failed });
      const failed = await failRun(row, e.message, { failedLocations: e.names, errors: e.failed.length });
      return { summary: toView(failed), done: true };
    }
    const msg = `Sync aborted while planning: ${errMsg(e)}`;
    await logEvent("error", "sync", msg, { runId: row.run_id });
    const failed = await failRun(row, msg, { errors: 1 });
    return { summary: toView(failed), done: true };
  }

  const { plan, idPrefix } = encodePlan(snap.changes.map((c) => ({ inventoryItemId: c.variant.inventoryItemId, quantity: c.target })));
  const meta: RunMeta = {
    shopifyUnits: snap.shopifyUnits,
    gtechUnits: snap.gtechUnits,
    targetUnits: snap.targetUnits,
    noBarcode: snap.noBarcode,
    noGtechMatch: snap.noGtechMatch,
    locations: snap.gtech.locations.map((l, i) => ({ code: l.code, name: l.name, ...snap.gtech.perLocation[i] })),
    idPrefix,
    lastProgressAt: nowIso(),
    leaseUntil: null,
  };
  const patch: Partial<RunRow> = {
    plan,
    unmatched: snap.unmatched,
    totals: meta,
    unchanged: snap.unchanged,
    skipped: snap.unmatched.length,
    total_variants: snap.variantCount,
    processed: snap.unchanged,
    cursor: 0,
    message: `Plan ready: ${plan.length} variant(s) to change, ${snap.unchanged} already correct, buffer ${SYNC_BUFFER_UNITS}.`,
  };
  const saved = await patchRunIfCursor(row.run_id, PLAN_CURSOR, patch);
  if (!saved) {
    const fresh = await getRun(row.run_id);
    return { summary: toView(fresh ?? row), done: !fresh || fresh.status !== "running", busy: true };
  }
  if (plan.length === 0) return { summary: toView(await finishRun(saved)), done: true };
  return { summary: toView(saved), done: false };
}

// ---------------------------------------------------------------- APPLY
async function applyPhase(row: RunRow): Promise<RunProgress> {
  const items = decodePlan(row);
  const start = row.cursor;
  if (start >= items.length) return { summary: toView(await finishRun(row)), done: true };

  const t0 = Date.now();
  let i = start;
  let batches = 0;
  let updated = 0, zero = 0, errors = 0;
  let consecutive = row.totals?.consecutiveFailures ?? 0;
  const samples = [...(row.totals?.errorSamples ?? [])];
  const pushSample = (s: string) => { if (samples.length < 25) samples.push(s); };
  let aborted: string | null = null;

  while (i < items.length && batches < MAX_BATCHES_PER_SLICE && Date.now() - t0 < SLICE_TIME_BUDGET_MS) {
    const chunk = items.slice(i, i + SHOPIFY_BATCH_SIZE);
    batches++;
    try {
      const res = await shopify.setInventoryQuantities(chunk);
      // the Shopify client may echo ids as GIDs even if we sent numeric ids: compare by the numeric tail
      const tail = (id: string) => id.slice(id.lastIndexOf("/") + 1);
      const bad = new Map(res.failed.map((f: { inventoryItemId: string; error: string }) => [tail(f.inventoryItemId), f.error]));
      for (const it of chunk) {
        if (bad.has(tail(it.inventoryItemId))) continue;
        if (it.quantity === 0) zero++;
        else updated++;
      }
      errors += bad.size;
      for (const [id, err] of bad) pushSample(`${id}: ${err}`);
      consecutive = 0;
    } catch (e) {
      errors += chunk.length;
      pushSample(`batch of ${chunk.length}: ${errMsg(e)}`);
      consecutive++;
      if (consecutive >= MAX_CONSECUTIVE_BATCH_FAILURES) aborted = `Shopify rejected ${consecutive} batches in a row (${errMsg(e)}).`;
    }
    i += chunk.length;
    if (aborted) break;
  }

  const newErrors = row.errors + errors;
  if (errors) await logEvent("error", "shopify", `Inventory sync: ${errors} update(s) failed in run ${row.run_id}. ${samples[0] ?? ""}`, { runId: row.run_id, samples: samples.slice(0, 5) });

  const patch: Partial<RunRow> = {
    cursor: i,
    updated: row.updated + updated,
    set_to_zero: row.set_to_zero + zero,
    errors: newErrors,
    processed: row.unchanged + i,
    totals: { ...(row.totals ?? {}), lastProgressAt: nowIso(), leaseUntil: null, errorSamples: samples, consecutiveFailures: consecutive },
    message: `Applying changes: ${i}/${items.length}…`,
  };
  const saved = await patchRunIfCursor(row.run_id, start, patch);
  if (!saved) {
    // another invocation committed this slice first – drop our counters
    const fresh = await getRun(row.run_id);
    return { summary: toView(fresh ?? row), done: !fresh || fresh.status !== "running", busy: true };
  }
  if (aborted) {
    const failed = await failRun(saved, `Sync stopped: ${aborted} ${i}/${items.length} changes were attempted; the rest will be picked up by the next run.`);
    await logEvent("error", "shopify", failed.message ?? aborted, { runId: row.run_id });
    return { summary: toView(failed), done: true };
  }
  if (i >= items.length) return { summary: toView(await finishRun(saved)), done: true };
  return { summary: toView(saved), done: false };
}

async function finishRun(row: RunRow): Promise<RunRow> {
  const samples = row.totals?.errorSamples;
  const status: SyncSummary["status"] = row.errors > 0 ? "partial" : "completed";
  const done = await patchRun(row.run_id, {
    status,
    finished_at: nowIso(),
    plan: null,
    processed: row.total_variants,
    message: describeFinish(row, samples),
    totals: { ...(row.totals ?? {}), lastProgressAt: nowIso(), leaseUntil: null },
  });
  await pruneOldUnmatched(row.run_id).catch(() => {});
  await logEvent(row.errors ? "warn" : "info", "sync", `Inventory sync ${status}: ${describeFinish(row, samples)}`, { runId: row.run_id });
  return done ?? { ...row, status };
}
