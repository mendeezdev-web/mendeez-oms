/**
 * Loads GTECH stock (all active locations) + the Shopify catalog and computes the target quantity per variant.
 * Used by the real sync (plan phase), the dry run and the reports.
 */
import { shopify } from "@/lib/shopify";
import { gtech } from "@/lib/gtech";
import { getLocations } from "@/lib/settings";
import { SYNC_BUFFER_UNITS, type GtechLocation } from "@/lib/config";
import { normalizeBarcode } from "@/lib/barcode";
import type { ShopifyVariant } from "@/lib/contracts";
import { GTECH_LOCATION_CONCURRENCY } from "./constants";

export class LocationLoadError extends Error {
  constructor(public failed: { name: string; code: string; error: string }[]) {
    super(
      `GTECH location(s) failed to load: ${failed.map((f) => `${f.name} (${f.code}): ${f.error}`).join("; ")}. ` +
        `Sync aborted – no Shopify quantities were changed.`,
    );
    this.name = "LocationLoadError";
  }
  get names() {
    return this.failed.map((f) => f.name);
  }
}

export function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Run fn over items with limited concurrency. */
export async function mapPool<T, R>(items: T[], concurrency: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

export interface GtechEntry {
  /** First raw barcode seen for this normalised key. */
  raw: string;
  qty: number;
  /** Per-location quantities, index-aligned with GtechAggregate.locations (only when requested). */
  per?: number[];
}
export interface GtechAggregate {
  locations: GtechLocation[];
  byBarcode: Map<string, GtechEntry>;
  perLocation: { units: number; barcodes: number }[];
}

export const targetFor = (gtechTotal: number) => Math.max(0, Math.floor(gtechTotal) - SYNC_BUFFER_UNITS);

/**
 * Load every ACTIVE location. If ANY location fails (error, bad payload) throws LocationLoadError
 * – a failed location is never treated as zero stock.
 */
export async function loadGtechStock(opts: { perLocation?: boolean } = {}): Promise<GtechAggregate> {
  const locations = (await getLocations()).filter((l) => l.active);
  if (locations.length === 0) throw new Error("No active GTECH locations are configured – sync aborted.");

  const failures: { name: string; code: string; error: string }[] = [];
  const loaded: { barcode: string; quantity: number }[][] = new Array(locations.length);

  await mapPool(locations, GTECH_LOCATION_CONCURRENCY, async (loc, idx) => {
    if (failures.length) return; // stop starting new locations once one failed
    try {
      const rows = await gtech.getLocationStock(loc.code);
      if (!Array.isArray(rows)) throw new Error("GTECH returned an invalid stock payload");
      const clean = rows.map((r) => {
        const q = Number(r.quantity);
        if (!Number.isFinite(q)) throw new Error(`invalid quantity for barcode ${String(r.barcode)}`);
        return { barcode: r.barcode, quantity: q };
      });
      loaded[idx] = clean;
    } catch (e) {
      failures.push({ name: loc.name, code: loc.code, error: errMsg(e) });
    }
  });
  if (failures.length) throw new LocationLoadError(failures);

  const byBarcode = new Map<string, GtechEntry>();
  const perLocation: { units: number; barcodes: number }[] = [];
  locations.forEach((_, li) => {
    const seen = new Set<string>();
    let units = 0;
    for (const row of loaded[li]) {
      const key = normalizeBarcode(row.barcode);
      if (!key) continue;
      let e = byBarcode.get(key);
      if (!e) {
        e = { raw: String(row.barcode).trim(), qty: 0, per: opts.perLocation ? new Array(locations.length).fill(0) : undefined };
        byBarcode.set(key, e);
      }
      e.qty += row.quantity;
      if (e.per) e.per[li] += row.quantity;
      units += row.quantity;
      seen.add(key);
    }
    perLocation.push({ units, barcodes: seen.size });
  });
  return { locations, byBarcode, perLocation };
}

export interface PlannedChange {
  variant: ShopifyVariant;
  target: number;
  entry?: GtechEntry;
}
export interface Snapshot {
  gtech: GtechAggregate;
  variantCount: number;
  changes: PlannedChange[];
  unchanged: number;
  /** [raw barcode, total GTECH quantity] for GTECH barcodes with no Shopify variant */
  unmatched: [string, number][];
  noBarcode: number;
  /** variants that have a barcode but no GTECH match (target 0) */
  noGtechMatch: number;
  shopifyUnits: number;
  gtechUnits: number;
  targetUnits: number;
}

/** GTECH first (abort before touching Shopify if a location fails), then the Shopify catalog, then diff. */
export async function buildSnapshot(opts: { perLocation?: boolean } = {}): Promise<Snapshot> {
  const g = await loadGtechStock(opts);
  const variants = await shopify.listVariants();

  const matched = new Set<string>();
  const changes: PlannedChange[] = [];
  let unchanged = 0, noBarcode = 0, noGtechMatch = 0, shopifyUnits = 0, targetUnits = 0;

  for (const v of variants) {
    const key = normalizeBarcode(v.barcode);
    const current = Number.isFinite(v.currentQty) ? v.currentQty : 0;
    let target = 0;
    let entry: GtechEntry | undefined;
    if (!key) noBarcode++;
    else {
      matched.add(key);
      entry = g.byBarcode.get(key);
      if (entry) target = targetFor(entry.qty);
      else noGtechMatch++;
    }
    shopifyUnits += current;
    targetUnits += target;
    if (current !== target) changes.push({ variant: v, target, entry });
    else unchanged++;
  }

  const unmatched: [string, number][] = [];
  let gtechUnits = 0;
  for (const [key, e] of g.byBarcode) {
    gtechUnits += Math.max(0, e.qty);
    if (!matched.has(key)) unmatched.push([e.raw, e.qty]);
  }
  return { gtech: g, variantCount: variants.length, changes, unchanged, unmatched, noBarcode, noGtechMatch, shopifyUnits, gtechUnits, targetUnits };
}
