/** Shopify order JSON -> OMS Order. Accepts REST/webhook (snake_case) and Admin GraphQL (camelCase) shapes. */
import { normalizePhone } from "../phone";
import type { Order, OrderItem } from "../types";

type Any = Record<string, any>;

/** Extract a number from "12.50", 12.5, {amount}, {shopMoney:{amount}}, {shop_money:{amount}}; undefined if absent. */
export function money(v: unknown): number | undefined {
  if (v === null || v === undefined || v === "") return undefined;
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v === "string") {
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  }
  if (typeof v === "object") {
    const o = v as Any;
    return money(o.amount ?? o.shopMoney ?? o.shop_money ?? o.presentmentMoney ?? o.presentment_money);
  }
  return undefined;
}

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
/** "gid://shopify/Order/123" -> "123" */
export const numericId = (v: unknown) => str(v).replace(/^gid:\/\/shopify\/\w+\//, "").split("?")[0];
export const toGid = (type: "Order" | "ProductVariant" | "InventoryItem" | "Location" | "LineItem", id: string | number) => {
  const s = str(id);
  return s.startsWith("gid://") ? s : `gid://shopify/${type}/${s}`;
};

const nodes = (c: any): Any[] => (Array.isArray(c) ? c : Array.isArray(c?.nodes) ? c.nodes : Array.isArray(c?.edges) ? c.edges.map((e: Any) => e.node) : []);

/** Convert an Admin GraphQL order node into the REST/webhook shape so there is one mapping path. */
export function gqlOrderToRest(o: Any): Any {
  const addr = (a: Any | null | undefined) =>
    a
      ? {
          name: a.name ?? [a.firstName, a.lastName].filter(Boolean).join(" "),
          first_name: a.firstName,
          last_name: a.lastName,
          address1: a.address1,
          address2: a.address2,
          city: a.city,
          province: a.province,
          zip: a.zip,
          country: a.country,
          phone: a.phone,
        }
      : null;
  return {
    id: o.id,
    name: o.name,
    created_at: o.createdAt,
    updated_at: o.updatedAt,
    cancelled_at: o.cancelledAt,
    email: o.email ?? o.customer?.email,
    phone: o.phone,
    note: o.note,
    financial_status: o.displayFinancialStatus,
    payment_gateway_names: o.paymentGatewayNames ?? [],
    total_price: money(o.currentTotalPriceSet ?? o.totalPriceSet),
    total_discounts: money(o.currentTotalDiscountsSet ?? o.totalDiscountsSet),
    total_shipping_price_set: o.currentShippingPriceSet ?? o.totalShippingPriceSet,
    customer: o.customer ? { first_name: o.customer.firstName, last_name: o.customer.lastName, phone: o.customer.phone, email: o.customer.email } : null,
    shipping_address: addr(o.shippingAddress),
    billing_address: addr(o.billingAddress),
    line_items: nodes(o.lineItems).map((l) => ({
      id: l.id,
      variant_id: l.variant?.id ?? null,
      title: l.title,
      variant_title: l.variantTitle,
      sku: l.sku ?? l.variant?.sku,
      barcode: l.variant?.barcode,
      quantity: l.currentQuantity ?? l.quantity,
      price: money(l.originalUnitPriceSet ?? l.discountedUnitPriceSet),
    })),
  };
}

export function isCod(raw: Any): boolean {
  const names: string[] = [
    ...(Array.isArray(raw.payment_gateway_names) ? raw.payment_gateway_names : []),
    ...(Array.isArray(raw.paymentGatewayNames) ? raw.paymentGatewayNames : []),
    raw.gateway,
  ]
    .filter(Boolean)
    .map((s) => String(s).toLowerCase());
  return names.some((n) => /cash\s*on\s*delivery|\bcod\b/.test(n));
}

export function mapOrder(rawIn: unknown): Order {
  if (!rawIn || typeof rawIn !== "object") throw new Error("mapOrder: expected an order object");
  let raw = rawIn as Any;
  // GraphQL node (camelCase) -> REST shape
  if (!Array.isArray(raw.line_items) && (raw.lineItems || raw.createdAt)) raw = gqlOrderToRest(raw);

  const shipping = (raw.shipping_address ?? {}) as Any;
  const billing = (raw.billing_address ?? {}) as Any;
  const customer = (raw.customer ?? {}) as Any;

  const rawNumber = str(raw.name) || str(raw.order_number);
  const id = rawNumber.replace(/^#/, "").trim();
  if (!id) throw new Error("mapOrder: order has no name/order_number");

  const customerName =
    str(shipping.name) ||
    [shipping.first_name, shipping.last_name].map(str).filter(Boolean).join(" ") ||
    [customer.first_name, customer.last_name].map(str).filter(Boolean).join(" ") ||
    str(billing.name) ||
    [billing.first_name, billing.last_name].map(str).filter(Boolean).join(" ") ||
    str(raw.email);

  // phone priority: shipping -> customer -> billing (then order-level / customer default address as last resorts)
  const phone =
    [shipping.phone, customer.phone, billing.phone, raw.phone, customer.default_address?.phone]
      .map((p) => normalizePhone(p))
      .find(Boolean) ?? "";

  const items: OrderItem[] = (Array.isArray(raw.line_items) ? raw.line_items : [])
    .map((l: Any): OrderItem => {
      const sku = str(l.sku);
      const qty = Number(l.current_quantity ?? l.quantity ?? 0);
      return {
        lineItemId: l.id !== undefined && l.id !== null ? numericId(l.id) : undefined,
        variantId: l.variant_id !== undefined && l.variant_id !== null && str(l.variant_id) ? toGid("ProductVariant", str(l.variant_id)) : undefined,
        title: str(l.title) || str(l.name) || "Item",
        variantTitle: str(l.variant_title) || undefined,
        barcode: str(l.barcode) || sku,
        sku: sku || undefined,
        quantity: Number.isFinite(qty) ? qty : 0,
        price: money(l.price) ?? 0,
      };
    })
    .filter((i: OrderItem) => i.quantity > 0); // fully-removed lines (order edits) are dropped

  const itemsTotal = items.reduce((a, i) => a + i.price * i.quantity, 0);
  const discount = money(raw.total_discounts) ?? 0;
  const shippingAmt =
    money(raw.total_shipping_price_set) ??
    (Array.isArray(raw.shipping_lines) ? raw.shipping_lines.reduce((a: number, s: Any) => a + (money(s.price) ?? 0), 0) : 0);
  const reported = money(raw.total_price ?? raw.current_total_price);
  const computed = itemsTotal - discount + shippingAmt;
  // Prefer Shopify's own total (correct even when taxes are added on top); fall back to the arithmetic.
  const total = reported !== undefined && reported > 0 ? reported : computed;

  const payment = isCod(raw) ? "COD" : "Prepaid";
  const created = str(raw.created_at) || new Date().toISOString();
  const address = [shipping.address1, shipping.address2].map(str).filter(Boolean).join(", ") || [billing.address1, billing.address2].map(str).filter(Boolean).join(", ");

  const shopifyOrderId = raw.admin_graphql_api_id ? str(raw.admin_graphql_api_id) : toGid("Order", numericId(raw.id));

  return {
    id,
    shopifyOrderId,
    stage: raw.cancelled_at ? "cancelled" : "pending",
    customerName,
    email: str(raw.email) || str(customer.email) || undefined,
    phone,
    address,
    city: str(shipping.city) || str(billing.city),
    items,
    discount,
    shipping: shippingAmt,
    total,
    payment,
    codAmount: payment === "COD" ? total : 0,
    comment: "",
    createdAt: created,
    updatedAt: str(raw.updated_at) || created,
  };
}
