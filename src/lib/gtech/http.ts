/**
 * GTECH HTTP layer.
 *
 * !!! GTECH's API documentation has NOT been provided yet. Everything in the "ASSUMPTIONS" section below is a GUESS.
 * When the real docs arrive, only this top section should need changes:
 *   - ENDPOINTS         : method + path templates
 *   - AUTH              : how the API key is sent
 *   - request builders  : buildStockQuery / buildCreateOrderBody / buildCourierBody / buildStatusBody
 *   - response mappers  : parseStockPage / parseOrderId
 * See ./README.md for the full list of assumptions.
 */
import { env, requireEnv } from "../env";
import { ECOMMERCE_LOCATION_CODE } from "../config";
import type { CourierId, Order } from "../types";
import type { GtechStockRow } from "../contracts";

// =====================================================================================
// ASSUMPTIONS  (edit here once the real GTECH docs are available)
// =====================================================================================

/** Paths are appended to GTECH_BASE_URL. `{id}` is replaced with the (URL-encoded) GTECH order id. */
export const ENDPOINTS = {
  stock: { method: "GET", path: "/api/stock" }, // ?location=<code>&page=<n>&pageSize=<n>
  createOrder: { method: "POST", path: "/api/orders" },
  attachCourier: { method: "PATCH", path: "/api/orders/{id}/courier" },
  updateStatus: { method: "PATCH", path: "/api/orders/{id}/status" },
  completeOrder: { method: "POST", path: "/api/orders/{id}/complete" },
} as const;

/** How GTECH_API_KEY is sent. Default: `Authorization: Bearer <key>`. Override with GTECH_AUTH_HEADER / GTECH_AUTH_SCHEME env. */
export function authHeaders(): Record<string, string> {
  const key = requireEnv("GTECH_API_KEY");
  const header = env("GTECH_AUTH_HEADER") ?? "Authorization";
  const scheme = env("GTECH_AUTH_SCHEME") ?? (header.toLowerCase() === "authorization" ? "Bearer" : "");
  return { [header]: scheme ? `${scheme} ${key}` : key };
}

export const PAGE_SIZE = 500;
export const REQUEST_TIMEOUT_MS = 25_000;
const MAX_PAGES = 400; // safety stop (400 x 500 = 200k rows per location)

/** Query string for one page of one location's stock. */
export function buildStockQuery(locationCode: string, page: number): Record<string, string | number> {
  return { location: locationCode, page, pageSize: PAGE_SIZE };
}

/**
 * Map one stock response page to rows. THROWS (GtechError) when the payload does not look like stock data.
 * Accepts: `[...]`, or `{data|items|results|rows|stock: [...]}`; row fields barcode|Barcode|itemBarcode|item_barcode|bar_code
 * and quantity|qty|stock|available|balance|closing_qty|Quantity.
 * `totalPages` / `hasMore` are returned when the response says so (else paging stops on a short page).
 */
export function parseStockPage(body: unknown, locationCode: string): { rows: GtechStockRow[]; totalPages?: number; hasMore?: boolean } {
  const rowsRaw = Array.isArray(body) ? body : firstArray(body, ["data", "items", "results", "rows", "stock", "Data", "Items"]);
  if (!rowsRaw) throw new GtechError(`GTECH stock response for location ${locationCode} is malformed (no rows array)`);
  const rows: GtechStockRow[] = rowsRaw.map((r, i) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const barcode = pick(o, ["barcode", "Barcode", "itemBarcode", "item_barcode", "bar_code", "BarCode"]);
    const qtyRaw = pick(o, ["quantity", "qty", "stock", "available", "balance", "closing_qty", "Quantity", "Qty"]);
    const qty = typeof qtyRaw === "number" ? qtyRaw : typeof qtyRaw === "string" && qtyRaw.trim() !== "" ? Number(qtyRaw) : NaN;
    if (barcode === undefined || barcode === null || String(barcode).trim() === "" || !Number.isFinite(qty)) {
      throw new GtechError(`GTECH stock response for location ${locationCode} is malformed (row ${i}: barcode/quantity missing or invalid)`);
    }
    return { barcode: String(barcode).trim(), quantity: qty };
  });
  const b = (body ?? {}) as Record<string, any>;
  const meta = (b.meta ?? b.pagination ?? b) as Record<string, any>;
  const totalPages = num(meta.totalPages ?? meta.total_pages ?? meta.pageCount ?? meta.last_page);
  const hasMoreRaw = meta.hasMore ?? meta.has_more ?? meta.hasNextPage ?? meta.has_next;
  return { rows, totalPages, hasMore: typeof hasMoreRaw === "boolean" ? hasMoreRaw : undefined };
}

/** POST body to create the order (with stock hold) at the E-Commerce location. */
export function buildCreateOrderBody(order: Order) {
  return {
    locationCode: ECOMMERCE_LOCATION_CODE,
    reference: order.id, // Shopify order number
    orderDate: order.createdAt,
    hold: true, // reserve stock at creation (dispatch time)
    customer: { name: order.customerName, phone: order.phone, email: order.email ?? null, address: order.address, city: order.city },
    payment: { method: order.payment, codAmount: order.codAmount },
    items: order.items.map((i) => ({ barcode: i.barcode, quantity: i.quantity, price: i.price })),
    discount: order.discount,
    shipping: order.shipping,
    total: order.total,
    courier: order.courier ? { name: order.courier, trackingNumber: order.trackingNumber ?? null } : null,
    notes: order.comment || null,
  };
}
export function buildCourierBody(courier: CourierId, trackingNumber: string) {
  return { courier, trackingNumber };
}
export function buildStatusBody(status: "cancelled" | "dispatched" | "delivered" | "returned") {
  return { status };
}

/** Pull the created order's id out of the create response. THROWS if absent. */
export function parseOrderId(body: unknown): string {
  const b = (body ?? {}) as Record<string, any>;
  const id = b.id ?? b.orderId ?? b.order_id ?? b.OrderId ?? b.data?.id ?? b.data?.orderId ?? b.order?.id ?? b.result?.id;
  if (id === undefined || id === null || String(id).trim() === "") throw new GtechError("GTECH createOrder response had no order id");
  return String(id);
}

// =====================================================================================
// Generic machinery (should not need to change)
// =====================================================================================

export class GtechError extends Error {
  constructor(message: string, public status?: number, public transient = false) {
    super(message);
    this.name = "GtechError";
  }
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const pick = (o: Record<string, unknown>, keys: string[]) => {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k];
  return undefined;
};
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
function firstArray(body: unknown, keys: string[]): unknown[] | null {
  if (!body || typeof body !== "object") return null;
  const o = body as Record<string, any>;
  for (const k of keys) {
    if (Array.isArray(o[k])) return o[k];
    // nested: { data: { items: [...] } }
    if (o[k] && typeof o[k] === "object" && !Array.isArray(o[k])) {
      const inner = firstArray(o[k], keys);
      if (inner) return inner;
    }
  }
  return null;
}

export interface RequestOpts {
  endpoint: { method: string; path: string };
  id?: string;
  query?: Record<string, string | number>;
  body?: unknown;
  /** attempts = 1 + retries */
  retries?: number;
  /** "all": retry on network/timeout/5xx/429 (idempotent calls). "safe": only 429/503 (non-idempotent POSTs). */
  retryOn?: "all" | "safe";
  /** label for error messages (e.g. `location 00100010003`) */
  label?: string;
}

export function baseUrl(): string {
  return requireEnv("GTECH_BASE_URL").replace(/\/+$/, "");
}

/** One HTTP call with timeout + retry/backoff. Returns parsed JSON (or null for empty bodies). Throws GtechError. */
export async function request(opts: RequestOpts): Promise<unknown> {
  const { endpoint, id, query, body, retries = 2, retryOn = "all", label = endpoint.path } = opts;
  let path = endpoint.path;
  if (id !== undefined) path = path.replace("{id}", encodeURIComponent(id));
  const qs = query ? "?" + Object.entries(query).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join("&") : "";
  const url = baseUrl() + path + qs;

  let last: GtechError | undefined;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) await sleep(Math.min(8000, 600 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 200));
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: endpoint.method,
        headers: { Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...authHeaders() },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: ctrl.signal,
      });
      const text = await res.text();
      if (!res.ok) {
        const retryable = retryOn === "all" ? res.status === 429 || res.status >= 500 : res.status === 429 || res.status === 503;
        last = new GtechError(`GTECH ${endpoint.method} ${label} failed: HTTP ${res.status} ${text.slice(0, 200)}`.trim(), res.status, retryable);
        if (retryable) continue;
        throw last;
      }
      if (!text.trim()) return null;
      try {
        return JSON.parse(text);
      } catch {
        throw new GtechError(`GTECH ${endpoint.method} ${label} returned non-JSON response: ${text.slice(0, 120)}`, res.status);
      }
    } catch (e) {
      if (e instanceof GtechError) {
        if (e.transient) continue;
        throw e;
      }
      const aborted = e instanceof Error && e.name === "AbortError";
      last = new GtechError(
        aborted ? `GTECH ${endpoint.method} ${label} timed out after ${REQUEST_TIMEOUT_MS / 1000}s` : `GTECH ${endpoint.method} ${label} network error: ${e instanceof Error ? e.message : String(e)}`,
        undefined,
        retryOn === "all",
      );
      if (last.transient) continue;
      throw last;
    } finally {
      clearTimeout(timer);
    }
  }
  throw last ?? new GtechError(`GTECH ${endpoint.method} ${label} failed`);
}

/** Fetch ALL rows for one location, paging internally. Throws (message includes the location code) on any failure. */
export async function fetchLocationStock(locationCode: string): Promise<GtechStockRow[]> {
  const all: GtechStockRow[] = [];
  let prevFirst: string | undefined;
  try {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const body = await request({ endpoint: ENDPOINTS.stock, query: buildStockQuery(locationCode, page), label: `stock location ${locationCode} page ${page}`, retries: 3 });
      const { rows, totalPages, hasMore } = parseStockPage(body, locationCode);
      const first = rows[0] ? `${rows[0].barcode}|${rows[0].quantity}|${rows[rows.length - 1].barcode}` : undefined;
      if (page > 1 && first !== undefined && first === prevFirst) {
        throw new GtechError(`GTECH returned the same page twice (paging not honoured?)`);
      }
      prevFirst = first;
      all.push(...rows);
      if (rows.length === 0) break;
      if (totalPages !== undefined) {
        if (page >= totalPages) break;
      } else if (hasMore !== undefined) {
        if (!hasMore) break;
      } else if (rows.length < PAGE_SIZE) break;
      if (page === MAX_PAGES) throw new GtechError(`GTECH stock exceeds ${MAX_PAGES} pages`);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new GtechError(msg.includes(locationCode) ? msg : `GTECH stock fetch failed for location ${locationCode}: ${msg}`, e instanceof GtechError ? e.status : undefined);
  }
  return all;
}
