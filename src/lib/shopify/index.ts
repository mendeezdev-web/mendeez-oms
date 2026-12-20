/**
 * Shopify client (Admin GraphQL). Real mode needs SHOPIFY_STORE_DOMAIN, SHOPIFY_ADMIN_TOKEN, SHOPIFY_WEBHOOK_SECRET,
 * SHOPIFY_LOCATION_ID (+ optional SHOPIFY_API_VERSION). Otherwise runs on in-memory mock data (see ./mock-data.ts).
 */
import { env, isMock, requireEnv } from "../env";
import { logEvent } from "../log";
import { normalizeBarcode } from "../barcode";
import type { ShopifyClient, ShopifyVariant } from "../contracts";
import type { Order, OrderItem } from "../types";
import { gql, throwUserErrors, ShopifyError } from "./graphql";
import { hmacSha256Base64, hmacSha256Base64Async, timingSafeEqual } from "./hmac";
import { mapOrder, toGid, numericId } from "./map";
import { MOCK_VARIANTS, mockState } from "./mock-data";

export { mapOrder } from "./map";
export { getMockRawOrders } from "./mock-data";

const locationGid = () => toGid("Location", requireEnv("SHOPIFY_LOCATION_ID"));

// ------------------------------------------------------------------ webhook verification
function webhookSecret(): string | null {
  const s = env("SHOPIFY_WEBHOOK_SECRET");
  if (s) return s;
  // No secret configured: only allowed in dev/mock, never in production.
  if (process.env.NODE_ENV !== "production" || env("FORCE_MOCK") === "true") return null;
  return "";
}

function verifyWebhook(rawBody: string, hmacHeader: string | null): boolean {
  const secret = webhookSecret();
  if (secret === null) return true; // dev/mock without secret
  if (!secret || !hmacHeader) return false;
  try {
    return timingSafeEqual(hmacSha256Base64(secret, rawBody), hmacHeader.trim());
  } catch {
    return false;
  }
}

/** Web Crypto variant of verifyWebhook (same semantics). */
export async function verifyWebhookAsync(rawBody: string, hmacHeader: string | null): Promise<boolean> {
  const secret = webhookSecret();
  if (secret === null) return true;
  if (!secret || !hmacHeader) return false;
  try {
    return timingSafeEqual(await hmacSha256Base64Async(secret, rawBody), hmacHeader.trim());
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------ extra (non-contract) API
export interface VariantsPage {
  variants: ShopifyVariant[];
  endCursor: string | null;
  hasNextPage: boolean;
}
export interface ShopifyClientExt extends ShopifyClient {
  /**
   * Webhook payloads (REST) have no barcode on line items. Call this after mapOrder() to replace
   * `item.barcode` with the variant's real barcode (falls back to sku). No-op on failure (logged).
   */
  enrichBarcodes(order: Order): Promise<Order>;
  /** One page of variants (resumable catalog scan for the inventory sync). Pass endCursor back to continue. */
  listVariantsPage(cursor?: string | null, pageSize?: number): Promise<VariantsPage>;
  verifyWebhookAsync(rawBody: string, hmacHeader: string | null): Promise<boolean>;
}

// ------------------------------------------------------------------ orders
const ORDER_FIELDS = `
  id name createdAt updatedAt cancelledAt email phone note displayFinancialStatus paymentGatewayNames
  currentTotalPriceSet { shopMoney { amount } }
  currentTotalDiscountsSet { shopMoney { amount } }
  currentShippingPriceSet { shopMoney { amount } }
  shippingAddress { name firstName lastName address1 address2 city province zip phone }
  billingAddress { name firstName lastName address1 address2 city province zip phone }
  customer { firstName lastName phone email }
  lineItems(first: 25) { nodes { id title variantTitle sku quantity currentQuantity originalUnitPriceSet { shopMoney { amount } } variant { id barcode sku } } }
`;

async function fetchOrdersSince(sinceIso: string): Promise<Order[]> {
  if (isMock("shopify")) return [...mockState().orders.values()].map((o) => mapOrder(o));
  const out: Order[] = [];
  let cursor: string | null = null;
  const q = `updated_at:>='${new Date(sinceIso).toISOString()}'`;
  for (let page = 0; page < 500; page++) {
    const data: any = await gql(
      `query Orders($q: String, $cursor: String) {
         orders(first: 20, after: $cursor, query: $q, sortKey: UPDATED_AT) {
           pageInfo { hasNextPage endCursor }
           nodes { ${ORDER_FIELDS} }
         }
       }`,
      { q, cursor },
      { costHint: 700 },
    );
    for (const node of data.orders.nodes) {
      try {
        out.push(mapOrder(node));
      } catch (e) {
        await logEvent("warn", "shopify", `Skipped unmappable order ${node?.name ?? node?.id}: ${e instanceof Error ? e.message : e}`);
      }
    }
    if (!data.orders.pageInfo.hasNextPage) break;
    cursor = data.orders.pageInfo.endCursor;
  }
  return out;
}

async function enrichBarcodes(order: Order): Promise<Order> {
  const ids = [...new Set(order.items.filter((i) => i.variantId).map((i) => i.variantId as string))];
  if (!ids.length) return order;
  try {
    const map = new Map<string, { barcode?: string; sku?: string }>();
    if (isMock("shopify")) {
      for (const v of MOCK_VARIANTS) map.set(v.variantId, { barcode: v.barcode, sku: v.sku });
    } else {
      const data: any = await gql(
        `query V($ids: [ID!]!) { nodes(ids: $ids) { ... on ProductVariant { id barcode sku } } }`,
        { ids },
        { costHint: 50 },
      );
      for (const n of data.nodes ?? []) if (n?.id) map.set(n.id, { barcode: n.barcode, sku: n.sku });
    }
    return {
      ...order,
      items: order.items.map((i) => {
        const v = i.variantId ? map.get(i.variantId) : undefined;
        return v ? { ...i, barcode: v.barcode?.trim() || v.sku?.trim() || i.barcode, sku: v.sku?.trim() || i.sku } : i;
      }),
    };
  } catch (e) {
    await logEvent("warn", "shopify", `Could not enrich barcodes for order ${order.id}: ${e instanceof Error ? e.message : e}`);
    return order;
  }
}

const UE = "userErrors { field message }";

async function updateOrderItems(order: Order, items: OrderItem[]): Promise<void> {
  if (!items.length) throw new ShopifyError("Cannot remove every item from an order in Shopify; cancel the order instead.");

  if (isMock("shopify")) {
    const raw = mockState().orders.get(numericId(order.shopifyOrderId));
    if (!raw) return; // order not from the mock set (e.g. user-created): nothing to edit
    raw.line_items = items.map((i, idx) => ({
      id: i.lineItemId ? Number(i.lineItemId) || i.lineItemId : 7900000000 + idx,
      variant_id: i.variantId ? Number(numericId(i.variantId)) : null,
      title: i.title,
      variant_title: i.variantTitle ?? "",
      sku: i.sku ?? i.barcode,
      quantity: i.quantity,
      current_quantity: i.quantity,
      price: i.price.toFixed(2),
    }));
    raw.updated_at = new Date().toISOString();
    return;
  }

  const id = toGid("Order", numericId(order.shopifyOrderId));
  const begin: any = await gql(
    `mutation($id: ID!) { orderEditBegin(id: $id) { calculatedOrder { id lineItems(first: 100) { nodes { id title sku quantity variant { id } } } } ${UE} } }`,
    { id },
    { costHint: 50 },
  );
  throwUserErrors("orderEditBegin", begin.orderEditBegin.userErrors);
  const calc = begin.orderEditBegin.calculatedOrder;
  const calcLines: { id: string; sku?: string; quantity: number; variant?: { id: string } | null }[] = calc.lineItems.nodes;
  const calcId: string = calc.id;

  // desired quantity per calculated line; unmatched items with a variant are added
  const desired = new Map<string, number>();
  const toAdd = new Map<string, number>();
  for (const it of items) {
    const vid = it.variantId ? toGid("ProductVariant", numericId(it.variantId)) : undefined;
    const nb = normalizeBarcode(it.barcode || it.sku);
    const line =
      (vid && calcLines.find((l) => l.variant?.id === vid)) ||
      (nb ? calcLines.find((l) => normalizeBarcode(l.sku) === nb) : undefined);
    if (line) desired.set(line.id, (desired.get(line.id) ?? 0) + it.quantity);
    else if (vid) toAdd.set(vid, (toAdd.get(vid) ?? 0) + it.quantity);
    else throw new ShopifyError(`Cannot add "${it.title}" to the Shopify order: no variant id.`);
  }

  let changed = false;
  for (const l of calcLines) {
    if (l.quantity === 0 && !desired.has(l.id)) continue;
    const want = desired.get(l.id) ?? 0;
    if (want === l.quantity) continue;
    const r: any = await gql(
      `mutation($id: ID!, $lineItemId: ID!, $quantity: Int!) { orderEditSetQuantity(id: $id, lineItemId: $lineItemId, quantity: $quantity, restock: false) { calculatedOrder { id } ${UE} } }`,
      { id: calcId, lineItemId: l.id, quantity: want },
      { costHint: 20 },
    );
    throwUserErrors("orderEditSetQuantity", r.orderEditSetQuantity.userErrors);
    changed = true;
  }
  for (const [variantId, quantity] of toAdd) {
    const r: any = await gql(
      `mutation($id: ID!, $variantId: ID!, $quantity: Int!) { orderEditAddVariant(id: $id, variantId: $variantId, quantity: $quantity, allowDuplicates: false) { calculatedOrder { id } ${UE} } }`,
      { id: calcId, variantId, quantity },
      { costHint: 20 },
    );
    throwUserErrors("orderEditAddVariant", r.orderEditAddVariant.userErrors);
    changed = true;
  }
  if (!changed) return; // nothing to commit (edit session is simply abandoned)

  const c: any = await gql(
    `mutation($id: ID!) { orderEditCommit(id: $id, notifyCustomer: false, staffNote: "Items updated from Mendeez OMS") { order { id } ${UE} } }`,
    { id: calcId },
    { costHint: 30 },
  );
  throwUserErrors("orderEditCommit", c.orderEditCommit.userErrors);
}

async function cancelOrder(shopifyOrderId: string): Promise<void> {
  if (isMock("shopify")) {
    const raw = mockState().orders.get(numericId(shopifyOrderId));
    if (raw) raw.cancelled_at = new Date().toISOString();
    return;
  }
  const r: any = await gql(
    `mutation($id: ID!) { orderCancel(orderId: $id, reason: OTHER, refund: false, restock: false, notifyCustomer: false, staffNote: "Cancelled from Mendeez OMS") { job { id } orderCancelUserErrors { field message code } } }`,
    { id: toGid("Order", numericId(shopifyOrderId)) },
    { costHint: 30 },
  );
  const errs: { message: string; code?: string }[] = r.orderCancel.orderCancelUserErrors ?? [];
  const real = errs.filter((e) => !/already.*cancel/i.test(e.message));
  if (real.length) throw new ShopifyError(`orderCancel: ${real.map((e) => e.message).join("; ")}`, 200, errs);
}

// ------------------------------------------------------------------ variants / inventory
function toVariant(n: any): ShopifyVariant {
  const level = n.inventoryItem?.inventoryLevel;
  const avail = level?.quantities?.find((q: any) => q.name === "available")?.quantity;
  const barcode = String(n.barcode ?? "").trim();
  const sku = String(n.sku ?? "").trim();
  return {
    variantId: n.id,
    inventoryItemId: n.inventoryItem?.id,
    barcode: barcode || sku,
    sku: sku || undefined,
    productTitle: n.product?.title ? (n.title && n.title !== "Default Title" ? `${n.product.title} - ${n.title}` : n.product.title) : String(n.title ?? ""),
    currentQty: typeof avail === "number" ? avail : 0,
  };
}

const VARIANT_FIELDS = (withLevel: boolean) => `
  id barcode sku title product { title }
  inventoryItem { id ${withLevel ? `inventoryLevel(locationId: $loc) { quantities(names: ["available"]) { name quantity } }` : ""} }`;

function mockVariant(v: (typeof MOCK_VARIANTS)[number]): ShopifyVariant {
  return {
    variantId: v.variantId,
    inventoryItemId: v.inventoryItemId,
    barcode: v.barcode,
    sku: v.sku,
    productTitle: `${v.productTitle} - ${v.variantTitle}`,
    currentQty: mockState().inventory.get(v.inventoryItemId) ?? 0,
  };
}

async function listVariantsPage(cursor?: string | null, pageSize = 100): Promise<VariantsPage> {
  if (isMock("shopify")) {
    const start = cursor ? Number(cursor) : 0;
    const slice = MOCK_VARIANTS.slice(start, start + pageSize);
    const end = start + slice.length;
    return { variants: slice.map(mockVariant), endCursor: end < MOCK_VARIANTS.length ? String(end) : null, hasNextPage: end < MOCK_VARIANTS.length };
  }
  const data: any = await gql(
    `query Variants($first: Int!, $cursor: String, $loc: ID!) {
       productVariants(first: $first, after: $cursor) {
         pageInfo { hasNextPage endCursor }
         nodes { ${VARIANT_FIELDS(true)} }
       }
     }`,
    { first: Math.min(100, Math.max(1, pageSize)), cursor: cursor ?? null, loc: locationGid() },
    { costHint: 550 },
  );
  const pv = data.productVariants;
  return {
    variants: pv.nodes.filter((n: any) => n.inventoryItem?.id).map(toVariant),
    endCursor: pv.pageInfo.endCursor ?? null,
    hasNextPage: !!pv.pageInfo.hasNextPage,
  };
}

async function listVariants(): Promise<ShopifyVariant[]> {
  const all: ShopifyVariant[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 2000; i++) {
    const page = await listVariantsPage(cursor);
    all.push(...page.variants);
    if (!page.hasNextPage) break;
    cursor = page.endCursor;
  }
  return all;
}

async function setInventoryQuantities(updates: { inventoryItemId: string; quantity: number }[]) {
  const failed: { inventoryItemId: string; error: string }[] = [];
  let ok = 0;
  // de-duplicate (last wins) and sanitise
  const dedup = new Map<string, number>();
  for (const u of updates) dedup.set(toGid("InventoryItem", numericId(u.inventoryItemId)), Math.max(0, Math.floor(Number(u.quantity) || 0)));
  const entries = [...dedup.entries()];

  if (isMock("shopify")) {
    const inv = mockState().inventory;
    for (const [id, q] of entries) {
      if (inv.has(id)) {
        inv.set(id, q);
        ok++;
      } else failed.push({ inventoryItemId: id, error: "Inventory item not found" });
    }
    return { ok, failed };
  }

  const loc = locationGid();
  for (let i = 0; i < entries.length; i += 100) {
    let batch = entries.slice(i, i + 100);
    for (let round = 0; round < 5 && batch.length; round++) {
      try {
        const r: any = await gql(
          `mutation($input: InventorySetQuantitiesInput!) { inventorySetQuantities(input: $input) { inventoryAdjustmentGroup { id } userErrors { field message code } } }`,
          {
            input: {
              name: "available",
              reason: "correction",
              ignoreCompareQuantity: true,
              quantities: batch.map(([inventoryItemId, quantity]) => ({ inventoryItemId, locationId: loc, quantity })),
            },
          },
          { costHint: 120 },
        );
        const errs: { field?: string[]; message: string }[] = r.inventorySetQuantities.userErrors ?? [];
        if (!errs.length) {
          ok += batch.length;
          batch = [];
          break;
        }
        // errors that point at a specific quantity row: fail those rows, retry the remainder
        const badIdx = new Map<number, string>();
        const general: string[] = [];
        for (const e of errs) {
          const qi = e.field?.indexOf("quantities");
          const idx = qi !== undefined && qi >= 0 ? Number(e.field![qi + 1]) : NaN;
          if (Number.isInteger(idx) && idx >= 0 && idx < batch.length) badIdx.set(idx, e.message);
          else general.push(e.message);
        }
        if (!badIdx.size) {
          for (const [id] of batch) failed.push({ inventoryItemId: id, error: general.join("; ") || "Unknown Shopify error" });
          await logEvent("error", "shopify", `inventorySetQuantities batch rejected (${batch.length} items): ${general.join("; ")}`);
          batch = [];
          break;
        }
        const next: [string, number][] = [];
        batch.forEach((b, idx) => {
          if (badIdx.has(idx)) failed.push({ inventoryItemId: b[0], error: badIdx.get(idx)! });
          else next.push(b);
        });
        batch = next;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        for (const [id] of batch) failed.push({ inventoryItemId: id, error: msg });
        await logEvent("error", "shopify", `inventorySetQuantities batch failed (${batch.length} items): ${msg}`);
        batch = [];
      }
    }
    for (const [id] of batch) failed.push({ inventoryItemId: id, error: "Gave up after repeated per-item errors" });
  }
  if (failed.length) await logEvent("warn", "shopify", `Inventory update: ${ok} ok, ${failed.length} failed`, { sample: failed.slice(0, 10) });
  return { ok, failed };
}

async function findVariantByBarcode(barcode: string): Promise<ShopifyVariant | null> {
  const want = normalizeBarcode(barcode);
  if (!want) return null;
  if (isMock("shopify")) {
    const v = MOCK_VARIANTS.find((x) => normalizeBarcode(x.barcode) === want || normalizeBarcode(x.sku) === want);
    return v ? mockVariant(v) : null;
  }
  const raw = String(barcode).trim();
  const candidates = new Set<string>([raw]);
  if (/^\d+$/.test(raw)) {
    candidates.add(raw.replace(/^0+/, "") || "0");
    candidates.add(want); // 7-digit padded form
  }
  for (const c of candidates) {
    for (const field of ["barcode", "sku"]) {
      const data: any = await gql(
        `query F($q: String!, $loc: ID!) { productVariants(first: 10, query: $q) { nodes { ${VARIANT_FIELDS(true)} } } }`,
        { q: `${field}:"${c.replace(/(["\\])/g, "\\$1")}"`, loc: locationGid() },
        { costHint: 80 },
      );
      const hit = data.productVariants.nodes.map(toVariant).find((v: ShopifyVariant) => normalizeBarcode(v.barcode) === want || normalizeBarcode(v.sku) === want);
      if (hit) return hit;
    }
  }
  return null;
}

export const shopify: ShopifyClientExt = {
  verifyWebhook,
  verifyWebhookAsync,
  mapOrder,
  fetchOrdersSince,
  updateOrderItems,
  cancelOrder,
  listVariants,
  listVariantsPage,
  setInventoryQuantities,
  findVariantByBarcode,
  enrichBarcodes,
};
