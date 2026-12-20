/**
 * Interfaces between backend modules. Each module is implemented by a different owner; code against these only.
 * Every external client MUST work in MOCK mode (deterministic fake data, no network) when its credentials are missing,
 * so the whole app can be demoed and tested without real credentials. Use `isMock('shopify' | 'gtech' | 'postex' | 'mnp')` from lib/env.ts.
 */
import type { CourierId, Order, OrderItem, TrackingInfo } from "./types";

// ---------------- Shopify (src/lib/shopify/index.ts exports `shopify: ShopifyClient`) ----------------
export interface ShopifyVariant {
  variantId: string;
  inventoryItemId: string;
  barcode: string; // raw barcode or sku
  sku?: string;
  productTitle: string;
  currentQty: number; // available at the sync location
}
export interface ShopifyClient {
  verifyWebhook(rawBody: string, hmacHeader: string | null): boolean;
  /** Map a raw Shopify order JSON (webhook or REST/GraphQL) to our Order (stage 'pending'). Normalises phone. */
  mapOrder(raw: unknown): Order;
  /** Orders created/updated since ISO time (paginated internally). */
  fetchOrdersSince(sinceIso: string): Promise<Order[]>;
  /** Replace the order's line items in Shopify (remove/swap) – uses order edit API. */
  updateOrderItems(order: Order, items: OrderItem[]): Promise<void>;
  cancelOrder(shopifyOrderId: string): Promise<void>;
  /** All variants with barcode + inventory item id (full catalog, paginated). */
  listVariants(): Promise<ShopifyVariant[]>;
  /** Set available quantity for many inventory items at the sync location. Batches internally (<=100/req). Throws per-batch errors. */
  setInventoryQuantities(updates: { inventoryItemId: string; quantity: number }[]): Promise<{ ok: number; failed: { inventoryItemId: string; error: string }[] }>;
  /** Single variant lookup by barcode (for the product check report). */
  findVariantByBarcode(barcode: string): Promise<ShopifyVariant | null>;
}

// ---------------- GTECH (src/lib/gtech/index.ts exports `gtech: GtechClient`) ----------------
export interface GtechStockRow {
  barcode: string; // raw barcode from GTECH
  quantity: number;
}
export interface GtechClient {
  /** Stock for ONE location. MUST throw on any failure (never return empty on error). Pages internally. */
  getLocationStock(locationCode: string): Promise<GtechStockRow[]>;
  /** Create the GTECH order (with stock hold) at the E-Commerce location, including courier details. Returns GTECH order id. */
  createOrder(order: Order): Promise<{ gtechOrderId: string }>;
  attachCourier(gtechOrderId: string, courier: CourierId, trackingNumber: string): Promise<void>;
  updateOrderStatus(gtechOrderId: string, status: "cancelled" | "dispatched" | "delivered" | "returned"): Promise<void>;
  /** The step that deducts stock. */
  completeOrder(gtechOrderId: string): Promise<void>;
}

// ---------------- Couriers (src/lib/couriers/index.ts exports `getCourier(id)` and `listCities(id)`) ----------------
export interface BookingResult {
  trackingNumber: string;
  raw?: unknown;
}
export interface CourierClient {
  id: CourierId;
  /** Exact city list the courier accepts. M&P may return a static list. */
  listCities(): Promise<string[]>;
  /** Throws Error with a clear human message on failure (shown per order). Validates inputs first (city, phone). */
  book(order: Order): Promise<BookingResult>;
  cancel(trackingNumber: string): Promise<void>;
  track(trackingNumber: string): Promise<TrackingInfo>;
}
// To add a courier: implement CourierClient and register it in src/lib/couriers/registry.ts, add the id to CourierId in types.ts.
