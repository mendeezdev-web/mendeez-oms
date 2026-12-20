/** Persistence for orders + order events. Maps Order <-> `orders` rows (snake_case). */
import { getStore, type Row } from "../store";
import { STAGES, type CourierId, type Order, type OrderEvent, type OrderItem, type PaymentMethod, type Stage } from "../types";

const round2 = (n: number) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/** Total = items − discount + shipping; COD amount = total for COD, 0 for prepaid. Applied on every save. */
export function computeTotals<T extends Pick<Order, "items" | "discount" | "shipping" | "payment">>(o: T) {
  const itemsSum = (o.items ?? []).reduce((s, it) => s + Number(it.quantity || 0) * Number(it.price || 0), 0);
  const total = round2(itemsSum - Number(o.discount || 0) + Number(o.shipping || 0));
  return { total, codAmount: o.payment === "COD" ? total : 0 };
}

export function rowToOrder(r: Row): Order {
  const items: OrderItem[] = Array.isArray(r.items) ? r.items : typeof r.items === "string" ? JSON.parse(r.items) : [];
  return {
    id: String(r.id),
    shopifyOrderId: String(r.shopify_order_id ?? ""),
    stage: (STAGES as readonly string[]).includes(r.stage) ? (r.stage as Stage) : "pending",
    customerName: r.customer_name ?? "",
    email: r.email ?? undefined,
    phone: r.phone ?? "",
    address: r.address ?? "",
    city: r.city ?? "",
    items,
    discount: Number(r.discount ?? 0),
    shipping: Number(r.shipping ?? 0),
    total: Number(r.total ?? 0),
    payment: (r.payment === "Prepaid" ? "Prepaid" : "COD") as PaymentMethod,
    codAmount: Number(r.cod_amount ?? 0),
    comment: r.comment ?? "",
    courier: (r.courier ?? undefined) as CourierId | undefined,
    trackingNumber: r.tracking_number ?? undefined,
    courierStatus: r.courier_status ?? undefined,
    lastError: r.last_error ?? undefined,
    gtechOrderId: r.gtech_order_id ?? undefined,
    gtechHoldCreated: !!r.gtech_hold_created,
    gtechCompleted: !!r.gtech_completed,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

export function orderToRow(o: Order): Row {
  return {
    id: o.id,
    shopify_order_id: o.shopifyOrderId || o.id,
    stage: o.stage,
    customer_name: o.customerName ?? "",
    email: o.email ?? null,
    phone: o.phone ?? "",
    address: o.address ?? "",
    city: o.city ?? "",
    items: o.items ?? [],
    discount: o.discount ?? 0,
    shipping: o.shipping ?? 0,
    total: o.total ?? 0,
    payment: o.payment,
    cod_amount: o.codAmount ?? 0,
    comment: o.comment ?? "",
    courier: o.courier ?? null,
    tracking_number: o.trackingNumber ?? null,
    courier_status: o.courierStatus ?? null,
    last_error: o.lastError ?? null,
    gtech_order_id: o.gtechOrderId ?? null,
    gtech_hold_created: !!o.gtechHoldCreated,
    gtech_completed: !!o.gtechCompleted,
    created_at: o.createdAt,
    updated_at: o.updatedAt,
  };
}

/** Apply central rules (totals, COD) and return a copy ready to persist. */
function normalise(o: Order): Order {
  const t = computeTotals(o);
  return { ...o, total: t.total, codAmount: t.codAmount, updatedAt: new Date().toISOString() };
}

export async function getOrder(id: string): Promise<Order | null> {
  const r = await getStore().get("orders", { id });
  return r ? rowToOrder(r) : null;
}

export async function getOrders(ids: string[]): Promise<Order[]> {
  if (!ids.length) return [];
  const rows = await getStore().list("orders", { in: { id: ids } });
  return rows.map(rowToOrder);
}

/** Insert a brand-new order (totals recomputed). Returns false when it already exists (never duplicates). */
export async function insertOrder(o: Order): Promise<boolean> {
  const store = getStore();
  const n = normalise({ ...o, createdAt: o.createdAt || new Date().toISOString() });
  if (await store.get("orders", { id: n.id })) return false;
  if (n.shopifyOrderId && (await store.get("orders", { shopify_order_id: n.shopifyOrderId }))) return false;
  try {
    await store.insert("orders", orderToRow(n));
  } catch (e) {
    // Lost a race with the webhook/sync running concurrently -> treat as existing.
    if (await store.get("orders", { id: n.id })) return false;
    throw e;
  }
  await addEvent(n.id, "created", `Order received from Shopify (${n.payment}, ${n.items.length} item${n.items.length === 1 ? "" : "s"})`);
  return true;
}

/** Persist changes to an existing order (totals + COD recomputed centrally). */
export async function saveOrder(o: Order): Promise<Order> {
  const n = normalise(o);
  const rows = await getStore().update("orders", { id: n.id }, orderToRow(n));
  if (!rows.length) throw new Error(`Order ${n.id} not found`);
  return rowToOrder(rows[0]);
}

/** Quick filters (AND-combined). `cod`/`prepaid` map to a store `eq`; the rest are evaluated in memory. */
export const ORDER_FILTER_KEYS = ["no_city", "cod", "prepaid", "has_error", "high_value", "out_of_stock"] as const;
export type OrderFilterKey = (typeof ORDER_FILTER_KEYS)[number];
export const HIGH_VALUE_THRESHOLD = 10_000;
/** Max rows scanned when an in-memory filter is active. */
const FILTER_SCAN_LIMIT = 2000;
const SCAN_PAGE = 1000;

export interface ListQuery {
  stage?: Stage;
  q?: string;
  limit?: number;
  offset?: number;
  filters?: OrderFilterKey[];
}
const SEARCH_COLUMNS = ["id", "customer_name", "phone", "tracking_number", "city"];

function searchOpt(q?: string) {
  const text = (q ?? "").trim().replace(/^#/, "");
  return text ? { columns: SEARCH_COLUMNS, text } : undefined;
}

const MEMORY_PREDICATES: Partial<Record<OrderFilterKey, (o: Order) => boolean>> = {
  no_city: (o) => !o.city.trim(),
  has_error: (o) => !!o.lastError,
  high_value: (o) => o.total >= HIGH_VALUE_THRESHOLD,
  out_of_stock: (o) => o.items.some((i) => i.inStock === false),
};

export async function listOrders(query: ListQuery): Promise<{ orders: Order[]; total: number }> {
  const store = getStore();
  const filters = new Set(query.filters ?? []);
  const limit = query.limit ?? 50;
  const offset = query.offset ?? 0;

  // COD and Prepaid are mutually exclusive, so asking for both can never match.
  if (filters.has("cod") && filters.has("prepaid")) return { orders: [], total: 0 };

  const eq: Row = {};
  if (query.stage) eq.stage = query.stage;
  if (filters.has("cod")) eq.payment = "COD";
  if (filters.has("prepaid")) eq.payment = "Prepaid";
  const opts = { eq: Object.keys(eq).length ? eq : undefined, search: searchOpt(query.q) };
  const order = { column: "created_at", ascending: false };

  const predicates = [...filters].map((f) => MEMORY_PREDICATES[f]).filter((p): p is (o: Order) => boolean => !!p);
  if (predicates.length === 0) {
    const [rows, total] = await Promise.all([store.list("orders", { ...opts, order, limit, offset }), store.count("orders", opts)]);
    return { orders: rows.map(rowToOrder), total };
  }

  // In-memory path: scan a bounded window (stage/search/payment already applied by the store), then filter + paginate.
  const scanned: Order[] = [];
  for (let from = 0; from < FILTER_SCAN_LIMIT; from += SCAN_PAGE) {
    const rows = await store.list("orders", { ...opts, order, limit: Math.min(SCAN_PAGE, FILTER_SCAN_LIMIT - from), offset: from });
    scanned.push(...rows.map(rowToOrder));
    if (rows.length < SCAN_PAGE) break;
  }
  const matched = scanned.filter((o) => predicates.every((p) => p(o)));
  return { orders: matched.slice(offset, offset + limit), total: matched.length };
}

/** Counts per stage (+ 'all'); respects the search text so tab badges match the current search. */
export async function countByStage(q?: string): Promise<Record<Stage | "all", number>> {
  const store = getStore();
  const search = searchOpt(q);
  const entries = await Promise.all([
    store.count("orders", { search }).then((n) => ["all", n] as const),
    ...STAGES.map((s) => store.count("orders", { eq: { stage: s }, search }).then((n) => [s, n] as const)),
  ]);
  return Object.fromEntries(entries) as Record<Stage | "all", number>;
}

export async function countOrders(): Promise<number> {
  return getStore().count("orders");
}

export async function addEvent(orderId: string, kind: string, message: string, meta?: Record<string, unknown>): Promise<void> {
  try {
    await getStore().insert("order_events", {
      id: crypto.randomUUID(),
      order_id: orderId,
      at: new Date().toISOString(),
      kind,
      message: message.slice(0, 2000),
      meta: meta ?? null,
    });
  } catch (e) {
    console.error("[oms] failed to write order event", orderId, kind, e);
  }
}

/** Newest first. */
export async function listEvents(orderId: string): Promise<OrderEvent[]> {
  const rows = await getStore().list("order_events", { eq: { order_id: orderId }, order: { column: "at", ascending: true } });
  return rows
    .map((r) => ({
      id: String(r.id),
      orderId: String(r.order_id),
      at: new Date(r.at).toISOString(),
      kind: r.kind as string,
      message: r.message as string,
      meta: (r.meta ?? undefined) as Record<string, unknown> | undefined,
    }))
    .reverse();
}
