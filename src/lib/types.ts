/** Shared domain types. Every module (backend + UI) imports from here. */

export const STAGES = [
  "pending",
  "inv_issue",
  "confirmed",
  "courier_booking",
  "approval",
  "dispatched",
  "pending_shipment",
  "delivered",
  "returned",
  "cancelled",
] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  pending: "Pending Orders",
  inv_issue: "Inv Issue",
  confirmed: "Confirmed Orders",
  courier_booking: "Courier Booking",
  approval: "Approval",
  dispatched: "Dispatched",
  pending_shipment: "Pending Shipment",
  delivered: "Delivered to Customer",
  returned: "Return Delivered",
  cancelled: "Cancelled",
};

export type CourierId = "postex" | "mnp";
export const COURIER_LABELS: Record<CourierId, string> = { postex: "PostEx", mnp: "M&P" };

export type PaymentMethod = "COD" | "Prepaid";

export interface OrderItem {
  /** Shopify line item id (string) – used when editing the order in Shopify */
  lineItemId?: string;
  variantId?: string;
  title: string;
  variantTitle?: string;
  /** Barcode if present, otherwise SKU. Matching uses lib/barcode.ts */
  barcode: string;
  sku?: string;
  quantity: number;
  price: number; // per unit
  /** Result of the last stock check */
  inStock?: boolean;
  available?: number;
}

export interface Order {
  /** Shopify order number, e.g. "1234" (no '#'). Primary key everywhere. */
  id: string;
  shopifyOrderId: string; // Shopify gid/numeric id
  stage: Stage;
  customerName: string;
  email?: string;
  /** Normalised to 03xxxxxxxxx */
  phone: string;
  address: string;
  /** Must match the courier city list exactly. Empty string = missing (highlight). */
  city: string;
  /** City as typed in Shopify. Read for display when `city` is blank; never saved. */
  shopifyCity?: string;
  items: OrderItem[];
  discount: number;
  shipping: number;
  total: number; // items - discount + shipping
  payment: PaymentMethod;
  codAmount: number; // total if COD else 0
  comment: string;
  courier?: CourierId;
  trackingNumber?: string;
  courierStatus?: string;
  /** Last booking/dispatch/stock error to show per order */
  lastError?: string;
  gtechOrderId?: string;
  gtechHoldCreated?: boolean;
  gtechCompleted?: boolean;
  createdAt: string; // ISO (Shopify created_at)
  updatedAt: string;
}

export interface OrderEvent {
  id: string;
  orderId: string;
  at: string;
  kind: string; // 'created' | 'stage' | 'comment' | 'edit' | 'booking' | 'error' | ...
  message: string;
  meta?: Record<string, unknown>;
}

export interface TrackingEvent {
  at: string;
  status: string;
  location?: string;
  note?: string;
}
export interface TrackingInfo {
  trackingNumber: string;
  courier: CourierId;
  /** Normalised bucket used to move orders automatically */
  state: "booked" | "in_transit" | "delivered" | "returned" | "cancelled" | "unknown";
  statusText: string;
  events: TrackingEvent[]; // newest first
}

// ---------- API contracts (UI <-> route handlers) ----------

export type OrderAction =
  | "approve" // pending -> confirmed | inv_issue (stock check)
  | "cancel" // any non-final stage -> cancelled (cancels courier + GTECH)
  | "recheck" // inv_issue -> re-run stock check
  | "to_booking" // confirmed -> courier_booking
  | "book" // courier_booking -> approval (needs courier)
  | "approve_booking" // approval -> dispatched
  | "dispatch" // dispatched -> pending_shipment (create GTECH order + hold)
  | "refresh_tracking"; // pending_shipment -> maybe delivered/returned

export interface ActionRequest {
  action: OrderAction;
  ids: string[];
  courier?: CourierId;
  /** book only: the previous attempt got no clear answer from the courier; the user checked the portal and wants to book again */
  confirmRetry?: boolean;
}
export interface ActionResult {
  id: string;
  ok: boolean;
  message: string;
  stage?: Stage;
}
export interface ActionResponse {
  results: ActionResult[];
}

export interface OrdersListResponse {
  orders: Order[];
  total: number;
  counts: Record<Stage | "all", number>;
}

/** PATCH /api/orders/[id] body – any subset */
export interface OrderPatch {
  customerName?: string;
  phone?: string;
  address?: string;
  city?: string;
  comment?: string;
  discount?: number;
  shipping?: number;
  /** Replace the whole item list (remove/swap items). Also pushed to Shopify. */
  items?: OrderItem[];
}

export interface ApiError {
  error: string;
}

// ---------- Inventory sync ----------
export interface SyncSummary {
  runId: string;
  startedAt: string;
  finishedAt?: string;
  status: "running" | "partial" | "completed" | "failed" | "dry_run";
  trigger: "cron" | "manual" | "dry_run";
  updated: number;
  setToZero: number;
  unchanged: number;
  skipped: number; // GTECH barcodes with no Shopify variant
  errors: number;
  totalVariants: number;
  processed: number;
  message?: string;
}
