/** GTECH stock check for orders. Any location failure => the whole check throws (never treated as zero). */
import { normalizeBarcode } from "../barcode";
import { ECOMMERCE_LOCATION_CODE } from "../config";
import { gtech } from "../gtech";
import { getLocations, getPolicy } from "../settings";
import type { GtechStockRow } from "../contracts";
import type { OrderItem } from "../types";

const TTL_MS = 60_000;
const CONCURRENCY = 4;

type CacheEntry = { at: number; promise: Promise<Map<string, number>> };
const g = globalThis as unknown as { __omsStockCache?: Map<string, CacheEntry> };
const cache = () => (g.__omsStockCache ??= new Map());

export function clearStockCache() {
  cache().clear();
}

function toMap(rows: GtechStockRow[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = normalizeBarcode(r.barcode);
    if (!k) continue;
    m.set(k, (m.get(k) ?? 0) + Number(r.quantity || 0));
  }
  return m;
}

/** Per-location stock (normalised barcode -> qty), cached ~60s. Failures are never cached. */
function locationStock(code: string): Promise<Map<string, number>> {
  const c = cache();
  const hit = c.get(code);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.promise;
  const promise = gtech.getLocationStock(code).then(toMap);
  const entry: CacheEntry = { at: Date.now(), promise };
  c.set(code, entry);
  promise.catch(() => {
    if (c.get(code) === entry) c.delete(code);
  });
  return promise;
}

/** Sum of stock per normalised barcode across the locations in scope. Throws if ANY location fails. */
export async function loadAvailability(): Promise<Map<string, number>> {
  const policy = await getPolicy();
  let codes: string[];
  if (policy.stockCheckScope === "ecommerce") {
    codes = [ECOMMERCE_LOCATION_CODE];
  } else {
    codes = (await getLocations()).filter((l) => l.active).map((l) => l.code);
    if (!codes.length) throw new Error("No active GTECH locations configured");
  }
  const maps: Map<string, number>[] = [];
  for (let i = 0; i < codes.length; i += CONCURRENCY) {
    const batch = codes.slice(i, i + CONCURRENCY);
    const settled = await Promise.allSettled(batch.map(locationStock));
    for (let j = 0; j < settled.length; j++) {
      const s = settled[j];
      if (s.status === "rejected") {
        const why = s.reason instanceof Error ? s.reason.message : String(s.reason);
        throw new Error(`GTECH stock for location ${batch[j]} could not be loaded: ${why}`);
      }
      maps.push(s.value);
    }
  }
  const total = new Map<string, number>();
  for (const m of maps) for (const [k, v] of m) total.set(k, (total.get(k) ?? 0) + v);
  return total;
}

export interface StockCheck {
  allInStock: boolean;
  items: OrderItem[];
  /** Human readable description of the short items (empty when all in stock) */
  shortages: string[];
}

/** Check every item. Same barcode on several lines is compared against the combined quantity. One missing piece fails the order. */
export async function checkItemsStock(items: OrderItem[]): Promise<StockCheck> {
  const avail = await loadAvailability();
  const need = new Map<string, number>();
  for (const it of items) {
    const k = normalizeBarcode(it.barcode || it.sku);
    if (k) need.set(k, (need.get(k) ?? 0) + it.quantity);
  }
  const shortages: string[] = [];
  const out = items.map((it) => {
    const k = normalizeBarcode(it.barcode || it.sku);
    const available = k ? (avail.get(k) ?? 0) : 0;
    const inStock = !!k && available >= (need.get(k) ?? it.quantity);
    if (!inStock) {
      const label = `${it.title}${it.variantTitle ? ` (${it.variantTitle})` : ""}`;
      shortages.push(
        k ? `${label} [${it.barcode}]: need ${need.get(k) ?? it.quantity}, available ${Math.max(0, available)}` : `${label}: no barcode/SKU`,
      );
    }
    return { ...it, inStock, available: Math.max(0, available) };
  });
  return { allInStock: out.length > 0 && shortages.length === 0, items: out, shortages: [...new Set(shortages)] };
}
