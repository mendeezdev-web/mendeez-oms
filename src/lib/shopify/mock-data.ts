/**
 * Deterministic MOCK data for Shopify (used when isMock('shopify')).
 * The catalog here is ALSO the basis of src/lib/gtech/mock-data.ts so that both mocks reference the same barcodes.
 */
import { normalizeBarcode } from "../barcode";

export interface MockCatalogItem {
  /** Raw barcode as stored in Shopify (mixed: "212", "0000345", "pj-34-4" ...) */
  barcode: string;
  productTitle: string;
  variantTitle: string;
  price: number;
}

type Spec = [product: string, price: number, variants: [variantTitle: string, barcode: string][]];

const SPECS: Spec[] = [
  ["Classic Cotton Kurta", 3490, [["S", "212"], ["M", "213"], ["L", "0000214"], ["XL", "215"]]],
  ["Cotton Pajama", 1490, [["32", "pj-34-1"], ["34", "pj-34-2"], ["36", "pj-34-3"], ["38", "pj-34-4"]]],
  ["Slim Fit Denim Jeans", 4990, [["28", "0000345"], ["30", "0000346"], ["32", "347"], ["34", "348"]]],
  ["Leather Wallet", 2490, [["Black", "9001"], ["Brown", "9002"]]],
  ["Polo T-Shirt", 1990, [["S", "PT-100-S"], ["M", "pt-100-m"], ["L", "PT-100-L"], ["XL", "PT-100-XL"]]],
  ["Waistcoat", 6990, [["M", "wc-77-m"], ["L", "wc-77-l"], ["XL", "wc-77-xl"]]],
  ["Formal Shirt", 3290, [["15", "5501"], ["16", "5502"], ["17", "0005503"]]],
  ["Winter Shawl", 3990, [["Grey", "shawl-gy"], ["Maroon", "shawl-mr"], ["Navy", "shawl-nv"]]],
  ["Leather Belt", 1790, [["32", "7101"], ["36", "7102"], ["40", "7103"]]],
  ["Kolhapuri Chappal", 2790, [["8", "kc-8"], ["9", "kc-9"], ["10", "kc-10"], ["11", "kc-11"]]],
  ["Socks Pack (3)", 690, [["Black", "88001"], ["White", "88002"], ["Grey", "88003"]]],
  ["Summer Cap", 890, [["Beige", "cap-01"], ["Olive", "cap-02"]]],
  // Exists in Shopify but NOT in GTECH -> sync must set it to 0
  ["Discontinued Scarf", 1290, [["Default", "nogtech-01"]]],
];

export const MOCK_CATALOG: MockCatalogItem[] = SPECS.flatMap(([productTitle, price, variants]) =>
  variants.map(([variantTitle, barcode]) => ({ barcode, productTitle, variantTitle, price })),
);

const byKey = new Map<string, MockCatalogItem>();
for (const c of MOCK_CATALOG) byKey.set(normalizeBarcode(c.barcode), c);
export function mockCatalogItem(barcode: string): MockCatalogItem | undefined {
  return byKey.get(normalizeBarcode(barcode));
}

/** Deterministic small hash (FNV-1a) */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export interface MockVariantRow {
  variantId: string; // gid
  inventoryItemId: string; // gid
  barcode: string;
  sku: string;
  productTitle: string;
  variantTitle: string;
  price: number;
}
export const MOCK_VARIANTS: MockVariantRow[] = MOCK_CATALOG.map((c, i) => ({
  variantId: `gid://shopify/ProductVariant/${44000000001 + i}`,
  inventoryItemId: `gid://shopify/InventoryItem/${55000000001 + i}`,
  barcode: c.barcode,
  sku: c.barcode,
  productTitle: c.productTitle,
  variantTitle: c.variantTitle,
  price: c.price,
}));

interface MockState {
  inventory: Map<string, number>; // inventoryItemId -> available
  orders: Map<string, any>; // raw REST-shaped orders keyed by numeric id
  baseTime: number;
}
const G = globalThis as unknown as { __mendeezShopifyMock?: MockState };
export function mockState(): MockState {
  if (!G.__mendeezShopifyMock) {
    const inventory = new Map<string, number>();
    for (const v of MOCK_VARIANTS) inventory.set(v.inventoryItemId, hash32(v.barcode) % 31);
    const baseTime = Date.now();
    const orders = new Map<string, any>();
    for (const o of buildMockRawOrders(baseTime)) orders.set(String(o.id), o);
    G.__mendeezShopifyMock = { inventory, orders, baseTime };
  }
  return G.__mendeezShopifyMock;
}

type OrderSpec = {
  n: number;
  name: string;
  phones: { shipping?: string; customer?: string; billing?: string };
  city: string;
  address: string;
  gateway: string;
  lines: [barcode: string, qty: number][];
  discount?: number;
  shipping?: number;
  minutesAgo: number;
};

const ORDER_SPECS: OrderSpec[] = [
  { n: 1001, name: "Ahmed Khan", phones: { shipping: "+92 300 1234567" }, city: "Karachi", address: "House 12, Street 4, DHA Phase 5", gateway: "Cash on Delivery (COD)", lines: [["212", 1], ["213", 2]], shipping: 250, minutesAgo: 5 },
  { n: 1002, name: "Sara Malik", phones: { shipping: "0321-7654321" }, city: "Lahore", address: "Flat 3B, Gulberg III, Main Boulevard", gateway: "Cash on Delivery (COD)", lines: [["215", 1], ["9001", 1]], shipping: 250, minutesAgo: 12 }, // 215 out of stock
  { n: 1003, name: "Bilal Hussain", phones: { shipping: "923331234567" }, city: "Islamabad", address: "Street 9, F-10/3", gateway: "shopify_payments", lines: [["pj-34-4", 2], ["0000345", 1]], shipping: 0, minutesAgo: 25 }, // prepaid
  { n: 1004, name: "Hina Farooq", phones: { shipping: "3001239876" }, city: "", address: "Block C, Bahria Town", gateway: "Cash on Delivery (COD)", lines: [["PT-100-S", 1], ["88001", 3]], shipping: 250, minutesAgo: 40 }, // missing city
  { n: 1005, name: "Usman Ali", phones: { billing: "0092 345 1112223" }, city: "Faisalabad", address: "Peoples Colony No.1, D Ground", gateway: "Cash on Delivery (COD)", lines: [["347", 1], ["7101", 2]], shipping: 250, minutesAgo: 66 }, // 347 out of stock
  { n: 1006, name: "Zainab Raza", phones: { customer: "+923451234000" }, city: "Multan", address: "Shah Rukn-e-Alam Colony", gateway: "Easypaisa", lines: [["5501", 1], ["shawl-gy", 1]], discount: 200, shipping: 250, minutesAgo: 90 }, // prepaid, discount
  { n: 1007, name: "Omar Sheikh", phones: { shipping: "12345" }, city: "karachi", address: "Block 7, Gulshan-e-Iqbal", gateway: "Cash on Delivery (COD)", lines: [["kc-9", 1]], shipping: 250, minutesAgo: 130 }, // invalid phone, wrong-case city
  { n: 1008, name: "Fatima Noor", phones: { shipping: "0345 5551212" }, city: "Peshawar", address: "University Town, Street 5", gateway: "Cash on Delivery (COD)", lines: [["0000346", 2], ["wc-77-m", 1], ["cap-01", 1]], shipping: 300, minutesAgo: 200 }, // 346 only 1 piece in GTECH (single location)
];

/** REST-webhook shaped raw orders (snake_case). Line items intentionally have `sku` but no `barcode` (like real webhooks). */
function buildMockRawOrders(baseTime: number): any[] {
  return ORDER_SPECS.map((s) => {
    const [first, ...rest] = s.name.split(" ");
    const last = rest.join(" ");
    const lines = s.lines.map(([barcode, qty], i) => {
      const v = MOCK_VARIANTS.find((x) => normalizeBarcode(x.barcode) === normalizeBarcode(barcode))!;
      return {
        id: 7000000000 + s.n * 10 + i,
        variant_id: Number(v.variantId.split("/").pop()),
        title: v.productTitle,
        variant_title: v.variantTitle,
        sku: v.sku,
        quantity: qty,
        current_quantity: qty,
        price: v.price.toFixed(2),
      };
    });
    const itemsTotal = lines.reduce((a, l) => a + Number(l.price) * l.quantity, 0);
    const discount = s.discount ?? 0;
    const shipping = s.shipping ?? 0;
    const created = new Date(baseTime - (s.minutesAgo + [0, 0, 1, 1, 1, 2, 4, 6][s.n % 8] * 1440) * 60_000).toISOString(); // spread demo orders over a week
    const addr = (phone?: string) => ({
      name: s.name,
      first_name: first,
      last_name: last,
      address1: s.address,
      address2: "",
      city: s.city,
      province: "",
      country: "Pakistan",
      zip: "",
      phone: phone ?? null,
    });
    return {
      id: 5000000000 + s.n,
      admin_graphql_api_id: `gid://shopify/Order/${5000000000 + s.n}`,
      name: `#${s.n}`,
      order_number: s.n,
      created_at: created,
      updated_at: created,
      email: `${first.toLowerCase()}@example.com`,
      phone: null,
      note: null,
      cancelled_at: null,
      financial_status: /cash/i.test(s.gateway) ? "pending" : "paid",
      payment_gateway_names: [s.gateway],
      currency: "PKR",
      total_discounts: discount.toFixed(2),
      total_price: (itemsTotal - discount + shipping).toFixed(2),
      total_shipping_price_set: { shop_money: { amount: shipping.toFixed(2), currency_code: "PKR" } },
      shipping_lines: [{ title: "Standard", price: shipping.toFixed(2) }],
      customer: { id: 8000000000 + s.n, first_name: first, last_name: last, email: `${first.toLowerCase()}@example.com`, phone: s.phones.customer ?? null },
      shipping_address: addr(s.phones.shipping),
      billing_address: addr(s.phones.billing),
      line_items: lines,
    };
  });
}

/** Raw REST-shaped mock orders (deep copy). Handy for a "simulate webhook" dev endpoint. */
export function getMockRawOrders(): any[] {
  return JSON.parse(JSON.stringify([...mockState().orders.values()]));
}
