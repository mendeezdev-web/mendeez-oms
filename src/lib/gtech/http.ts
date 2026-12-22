/**
 * GTECH HTTP layer.
 *
 * STOCK is VERIFIED: it comes from the Mendeez Cloudflare relay (GTECH_STOCK_BASE_URL) - `GET /gtech-balance?api=<key>&Location=<code>`,
 * one call per location, no paging, rows `{barcode, location, balanceQty}` (holds already subtracted; may be negative).
 * The ORDER endpoints (create / courier / status / complete) are still GUESSES: GTECH's order API documentation has NOT been provided.
 * When the real docs arrive, only this top section should need changes:
 *   - ENDPOINTS         : method + path templates
 *   - AUTH              : how the API key is sent
 *   - request builders  : buildStockQuery / buildCreateOrderBody / buildCourierBody / buildStatusBody
 *   - response mappers  : parseOrderId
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
  stock: { method: "GET", path: "/gtech-balance" }, // on GTECH_STOCK_BASE_URL (the relay): ?api=<key>&Location=<code>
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

export const REQUEST_TIMEOUT_MS = 25_000;
/** A stock call returns a whole location at once and took 9-21 s in practice, so it gets a long timeout. */
export const STOCK_TIMEOUT_MS = 60_000;

/** The relay takes the key in the address (`api=`), not in a header, and the location as `Location=` (capital L). */
export function buildStockQuery(locationCode: string): Record<string, string> {
  return { api: requireEnv("GTECH_API_KEY"), Location: locationCode };
}

/** Base address for stock calls: the relay. */
export function stockBaseUrl(): string {
  return requireEnv("GTECH_STOCK_BASE_URL").replace(/\/+$/, "");
}

/**
 * Map the stock response of one location to rows. THROWS (GtechError) when the payload does not look like stock data.
 * Real shape: `[{"barcode":"0000182","location":"00100010019","balanceQty":1.00}, ...]` (a plain list, no paging).
 * Also tolerates `{data|items|results|rows|stock: [...]}`. Barcodes are kept as text (leading zeros). Quantity may be negative.
 */
export function parseStockRows(body: unknown, locationCode: string): GtechStockRow[] {
  const rowsRaw = Array.isArray(body) ? body : firstArray(body, ["data", "items", "results", "rows", "stock", "Data", "Items"]);
  if (!rowsRaw) throw new GtechError(`GTECH stock response for location ${locationCode} is malformed (no rows array)`);
  return rowsRaw.map((r, i) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const barcode = pick(o, ["barcode", "Barcode", "itemBarcode", "item_barcode", "bar_code", "BarCode"]);
    const qtyRaw = pick(o, ["balanceQty", "BalanceQty", "quantity", "qty", "Quantity", "Qty"]);
    const qty = typeof qtyRaw === "number" ? qtyRaw : typeof qtyRaw === "string" && qtyRaw.trim() !== "" ? Number(qtyRaw) : NaN;
    if (barcode === undefined || barcode === null || String(barcode).trim() === "" || !Number.isFinite(qty)) {
      throw new GtechError(`GTECH stock response for location ${locationCode} is malformed (row ${i}: barcode/quantity missing or invalid)`);
    }
    return { barcode: String(barcode).trim(), quantity: qty };
  });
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
  /** Use this base address instead of GTECH_BASE_URL (the stock relay). */
  base?: string;
  /** The key is already in `query`: send no auth header. */
  keyInQuery?: boolean;
  /** Per-attempt timeout (default REQUEST_TIMEOUT_MS). */
  timeoutMs?: number;
}

/** Strip the API key from any text that may end up in a log or an error message. */
function redact(text: string): string {
  const key = env("GTECH_API_KEY");
  if (!key) return text;
  return text.split(key).join("***").split(encodeURIComponent(key)).join("***");
}

export function baseUrl(): string {
  return requireEnv("GTECH_BASE_URL").replace(/\/+$/, "");
}

/** One HTTP call with timeout + retry/backoff. Returns parsed JSON (or null for empty bodies). Throws GtechError. */
const mkErr = (message: string, status?: number, transient = false) => new GtechError(redact(message), status, transient);

export async function request(opts: RequestOpts): Promise<unknown> {
  const { endpoint, id, query, body, retries = 2, retryOn = "all", label = endpoint.path, keyInQuery = false, timeoutMs = REQUEST_TIMEOUT_MS } = opts;
  let path = endpoint.path;
  if (id !== undefined) path = path.replace("{id}", encodeURIComponent(id));
  const qs = query ? "?" + Object.entries(query).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join("&") : "";
  const url = (opts.base ?? baseUrl()) + path + qs;

  let last: GtechError | undefined;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) await sleep(Math.min(8000, 600 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 200));
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: endpoint.method,
        headers: { Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(keyInQuery ? {} : authHeaders()) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: ctrl.signal,
      });
      const text = await res.text();
      if (!res.ok) {
        const retryable = retryOn === "all" ? res.status === 429 || res.status >= 500 : res.status === 429 || res.status === 503;
        last = mkErr(`GTECH ${endpoint.method} ${label} failed: HTTP ${res.status} ${text.slice(0, 200)}`.trim(), res.status, retryable);
        if (retryable) continue;
        throw last;
      }
      if (!text.trim()) return null;
      try {
        return JSON.parse(text);
      } catch {
        throw mkErr(`GTECH ${endpoint.method} ${label} returned non-JSON response: ${text.slice(0, 120)}`, res.status);
      }
    } catch (e) {
      if (e instanceof GtechError) {
        if (e.transient) continue;
        throw e;
      }
      const aborted = e instanceof Error && e.name === "AbortError";
      last = mkErr(
        aborted ? `GTECH ${endpoint.method} ${label} timed out after ${timeoutMs / 1000}s` : `GTECH ${endpoint.method} ${label} network error: ${e instanceof Error ? e.message : String(e)}${(e as { cause?: { code?: string; message?: string } })?.cause ? ` (${(e as { cause?: { code?: string; message?: string } }).cause?.code ?? (e as { cause?: { message?: string } }).cause?.message})` : ""}`,
        undefined,
        retryOn === "all",
      );
      if (last.transient) continue;
      throw last;
    } finally {
      clearTimeout(timer);
    }
  }
  throw last ?? mkErr(`GTECH ${endpoint.method} ${label} failed`);
}

/** Fetch ALL rows for one location (one call, no paging). Throws (message includes the location code) on any failure. */
export async function fetchLocationStock(locationCode: string): Promise<GtechStockRow[]> {
  try {
    const body = await request({
      endpoint: ENDPOINTS.stock,
      base: stockBaseUrl(),
      query: buildStockQuery(locationCode),
      keyInQuery: true,
      timeoutMs: STOCK_TIMEOUT_MS,
      label: `stock location ${locationCode}`,
      retries: 2,
    });
    return parseStockRows(body, locationCode);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new GtechError(redact(msg.includes(locationCode) ? msg : `GTECH stock fetch failed for location ${locationCode}: ${msg}`), e instanceof GtechError ? e.status : undefined);
  }
}
