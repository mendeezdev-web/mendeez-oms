 
/** Maps a raw `orders` table row (snake_case, see supabase/migrations/0001_init.sql) to the shared Order type. Self-contained on purpose. */
import type { CourierId, Order, OrderItem, PaymentMethod, Stage } from "@/lib/types";

type Row = Record<string, any>;

function parseItems(v: unknown): OrderItem[] {
  let raw: unknown = v;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = [];
    }
  }
  if (!Array.isArray(raw)) return [];
  return raw.map((i: any) => ({
    lineItemId: i?.lineItemId,
    variantId: i?.variantId,
    title: String(i?.title ?? ""),
    variantTitle: i?.variantTitle ?? undefined,
    barcode: String(i?.barcode ?? i?.sku ?? ""),
    sku: i?.sku ?? undefined,
    quantity: Number(i?.quantity ?? 1),
    price: Number(i?.price ?? 0),
    inStock: i?.inStock,
    available: i?.available,
  }));
}

export function rowToOrder(r: Row): Order {
  return {
    id: String(r.id),
    shopifyOrderId: String(r.shopify_order_id ?? ""),
    stage: (r.stage ?? "pending") as Stage,
    customerName: r.customer_name ?? "",
    email: r.email ?? undefined,
    phone: r.phone ?? "",
    address: r.address ?? "",
    city: r.city ?? "",
    items: parseItems(r.items),
    discount: Number(r.discount ?? 0),
    shipping: Number(r.shipping ?? 0),
    total: Number(r.total ?? 0),
    payment: (r.payment ?? "COD") as PaymentMethod,
    codAmount: Number(r.cod_amount ?? 0),
    comment: r.comment ?? "",
    courier: (r.courier ?? undefined) as CourierId | undefined,
    trackingNumber: r.tracking_number ?? undefined,
    courierStatus: r.courier_status ?? undefined,
    lastError: r.last_error ?? undefined,
    gtechOrderId: r.gtech_order_id ?? undefined,
    gtechHoldCreated: !!r.gtech_hold_created,
    gtechCompleted: !!r.gtech_completed,
    createdAt: r.created_at ?? "",
    updatedAt: r.updated_at ?? "",
  };
}
