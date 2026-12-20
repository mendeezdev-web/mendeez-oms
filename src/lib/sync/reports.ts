/** Read-only features: dry run, status, unmatched/totals reports and the single-product check. No Shopify writes. */
import { shopify } from "@/lib/shopify";
import { gtech } from "@/lib/gtech";
import { getLocations } from "@/lib/settings";
import { SYNC_BUFFER_UNITS } from "@/lib/config";
import { normalizeBarcode } from "@/lib/barcode";
import type { ShopifyVariant } from "@/lib/contracts";
import { DRY_RUN_SAMPLE, GTECH_LOCATION_CONCURRENCY, RUN_LIST_LIMIT } from "./constants";
import { buildSnapshot, errMsg, mapPool, targetFor } from "./snapshot";
import { listRuns, toView, type RunRow } from "./runs";
import type {
  DryRunChange, DryRunResult, ProductCheck, ProductLocationStock, RunProgress, SyncStatusResponse, TotalsReport, UnmatchedReport,
} from "./types";

/** What the next sync would change. Nothing is written and nothing (not even the plan) is persisted. */
export async function computeDryRun(): Promise<DryRunResult> {
  const snap = await buildSnapshot({ perLocation: true });
  const names = snap.gtech.locations.map((l) => l.name);
  const sorted = [...snap.changes].sort((a, b) => Math.abs(b.target - b.variant.currentQty) - Math.abs(a.target - a.variant.currentQty));
  const sample: DryRunChange[] = sorted.slice(0, DRY_RUN_SAMPLE).map((c) => {
    const perLocation: Record<string, number> = {};
    c.entry?.per?.forEach((q, i) => { if (q !== 0) perLocation[names[i]] = q; });
    return {
      barcode: c.variant.barcode,
      sku: c.variant.sku,
      product: c.variant.productTitle,
      current: c.variant.currentQty,
      target: c.target,
      gtechTotal: c.entry?.qty ?? 0,
      perLocation,
      matched: !!c.entry,
    };
  });
  return {
    generatedAt: new Date().toISOString(),
    totalVariants: snap.variantCount,
    toUpdate: snap.changes.filter((c) => c.target > 0).length,
    toZero: snap.changes.filter((c) => c.target === 0).length,
    unchanged: snap.unchanged,
    skipped: snap.unmatched.length,
    noBarcode: snap.noBarcode,
    shopifyUnits: snap.shopifyUnits,
    gtechUnits: snap.gtechUnits,
    targetUnits: snap.targetUnits,
    bufferUnits: SYNC_BUFFER_UNITS,
    locationsUsed: snap.gtech.locations.length,
    sample,
    sampleLimit: DRY_RUN_SAMPLE,
  };
}

/** Wrap a dry run as a (non-persisted) progress object. */
export async function dryRunProgress(): Promise<RunProgress> {
  const d = await computeDryRun();
  return {
    done: true,
    dryRun: d,
    summary: {
      runId: "dry-run",
      startedAt: d.generatedAt,
      finishedAt: d.generatedAt,
      status: "dry_run",
      trigger: "dry_run",
      updated: d.toUpdate,
      setToZero: d.toZero,
      unchanged: d.unchanged,
      skipped: d.skipped,
      errors: 0,
      totalVariants: d.totalVariants,
      processed: d.totalVariants,
      message: `Preview only – no changes were made.`,
      phase: "done",
      plannedChanges: d.toUpdate + d.toZero,
      cursor: 0,
    },
  };
}

export async function getStatus(): Promise<SyncStatusResponse> {
  const runs = (await listRuns(RUN_LIST_LIMIT)).map(toView);
  return { latest: runs[0] ?? null, runs };
}

export async function getUnmatchedReport(): Promise<UnmatchedReport> {
  const rows = await listRuns(25);
  const r = rows.find((x: RunRow) => (x.status === "completed" || x.status === "partial") && x.unmatched);
  if (!r) return { runId: null, at: null, items: [] };
  const items = (r.unmatched ?? []).map(([barcode, quantity]) => ({ barcode, quantity })).sort((a, b) => b.quantity - a.quantity);
  return { runId: r.run_id, at: r.finished_at ?? r.started_at, items };
}

export async function getTotalsReport(): Promise<TotalsReport> {
  const rows = await listRuns(25);
  const r = rows.find((x) => x.totals?.shopifyUnits !== undefined);
  if (!r || !r.totals) return { runId: null, at: null, shopifyUnits: 0, gtechUnits: 0, targetUnits: 0, difference: 0, locations: [] };
  const t = r.totals;
  const shopifyUnits = t.shopifyUnits ?? 0, gtechUnits = t.gtechUnits ?? 0;
  return {
    runId: r.run_id,
    at: r.started_at,
    shopifyUnits,
    gtechUnits,
    targetUnits: t.targetUnits ?? 0,
    difference: shopifyUnits - gtechUnits,
    locations: t.locations ?? [],
  };
}

/** Single-product check: each active GTECH location is loaded individually; failures are reported, never zeroed. */
export async function checkProduct(barcodeInput: string): Promise<ProductCheck> {
  const barcode = barcodeInput.trim();
  const normalized = normalizeBarcode(barcode);
  if (!normalized) throw new Error("Enter a barcode");
  const locations = (await getLocations()).filter((l) => l.active);

  const locs: ProductLocationStock[] = await mapPool(locations, GTECH_LOCATION_CONCURRENCY, async (loc) => {
    try {
      const rows = await gtech.getLocationStock(loc.code);
      let q = 0;
      for (const r of rows) if (normalizeBarcode(r.barcode) === normalized) q += Number(r.quantity) || 0;
      return { code: loc.code, name: loc.name, quantity: q };
    } catch (e) {
      return { code: loc.code, name: loc.name, quantity: null, error: errMsg(e) };
    }
  });

  let variant: ShopifyVariant | null = null;
  let shopifyError: string | undefined;
  try {
    variant = await shopify.findVariantByBarcode(barcode);
    if (!variant && normalized !== barcode) variant = await shopify.findVariantByBarcode(normalized);
  } catch (e) {
    shopifyError = errMsg(e);
  }

  const complete = locs.length > 0 && locs.every((l) => l.quantity !== null);
  const gtechTotal = locs.reduce((s, l) => s + (l.quantity ?? 0), 0);
  let targetQty: number | null = null;
  let note: string | undefined;
  if (!complete) note = "One or more GTECH locations failed to load, so the target quantity cannot be calculated (failed locations are never counted as zero).";
  else if (!variant) note = shopifyError ? "Shopify lookup failed." : "No Shopify variant has this barcode – a sync would skip it (reported as unmatched).";
  else targetQty = targetFor(gtechTotal);

  return {
    barcode,
    normalized,
    locations: locs,
    gtechTotal,
    complete,
    shopify: variant
      ? { found: true, productTitle: variant.productTitle, variantId: variant.variantId, sku: variant.sku, currentQty: variant.currentQty }
      : { found: false, error: shopifyError },
    bufferUnits: SYNC_BUFFER_UNITS,
    targetQty,
    note,
  };
}
