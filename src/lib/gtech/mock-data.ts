/**
 * Deterministic MOCK data for GTECH (used when isMock('gtech')). Same barcodes as src/lib/shopify/mock-data.ts, with:
 *  - zero total stock for some barcodes (215, 347, 9002, PT-100-XL, wc-77-xl, kc-11, 88003)
 *  - some barcodes in a single location only (pj-34-4: Factory, 0000346: Lucky One x1, shawl-nv, cap-02)
 *  - 2 GTECH-only barcodes ("0009999", "GT-ONLY-77") with no Shopify variant
 *  - "nogtech-01" (Shopify only) is absent from GTECH
 *  - GTECH formats barcodes its own way: numeric zero-padded to 7 digits, letters upper-case (matching must normalise)
 */
import { DEFAULT_LOCATIONS, ECOMMERCE_LOCATION_CODE } from "../config";
import { normalizeBarcode } from "../barcode";
import { MOCK_CATALOG, hash32 } from "../shopify/mock-data";
import type { GtechStockRow } from "../contracts";

const LOC = {
  dha: "00100010001",
  warehouse: "00100010002",
  ocean: "00100010003",
  atrium: "00100010004",
  tariq: "00100010008",
  lucky: "00100010009",
  square: "00100010017",
  ecom: ECOMMERCE_LOCATION_CODE,
  dolmen: "00100010023",
  factory: "00100020001",
};

type StockMap = Record<string, number>;

/** Explicit overrides keyed by normalised barcode. `{}` => zero everywhere. */
const OVERRIDES: Record<string, StockMap> = {
  [normalizeBarcode("215")]: {},
  [normalizeBarcode("347")]: {},
  [normalizeBarcode("9002")]: {},
  [normalizeBarcode("PT-100-XL")]: {},
  [normalizeBarcode("wc-77-xl")]: {},
  [normalizeBarcode("kc-11")]: {},
  [normalizeBarcode("88003")]: {},
  [normalizeBarcode("pj-34-4")]: { [LOC.factory]: 60 }, // single location
  [normalizeBarcode("0000346")]: { [LOC.lucky]: 1 }, // single location, 1 piece
  [normalizeBarcode("shawl-nv")]: { [LOC.ocean]: 6 },
  [normalizeBarcode("cap-02")]: { [LOC.dolmen]: 3 },
  [normalizeBarcode("212")]: { [LOC.ecom]: 12, [LOC.warehouse]: 40 },
  [normalizeBarcode("213")]: { [LOC.warehouse]: 25, [LOC.tariq]: 3 },
};

const GTECH_ONLY: { barcode: string; stock: StockMap }[] = [
  { barcode: "0009999", stock: { [LOC.warehouse]: 14, [LOC.square]: 2 } },
  { barcode: "GT-ONLY-77", stock: { [LOC.factory]: 30 } },
];

/** How GTECH would store the barcode: numeric padded to 7 digits, alphanumeric upper-case. */
export function gtechBarcodeFormat(shopifyBarcode: string): string {
  const n = normalizeBarcode(shopifyBarcode);
  return /^\d+$/.test(n) ? n : n.toUpperCase();
}

function defaultStock(barcode: string): StockMap {
  const h = hash32(barcode);
  const codes = DEFAULT_LOCATIONS.map((l) => l.code);
  const out: StockMap = {};
  const n = 2 + (h % 3); // 2-4 locations
  for (let i = 0; i < n; i++) {
    const code = codes[(h + i * 3) % codes.length];
    out[code] = 2 + ((h >>> (i * 5)) % 19); // 2..20 per location
  }
  return out;
}

const BASE: Map<string, StockMap> = new Map(); // gtech raw barcode -> stock per location
for (const c of MOCK_CATALOG) {
  const key = normalizeBarcode(c.barcode);
  if (key === normalizeBarcode("nogtech-01")) continue; // not in GTECH
  BASE.set(gtechBarcodeFormat(c.barcode), OVERRIDES[key] ?? defaultStock(c.barcode));
}
for (const g of GTECH_ONLY) BASE.set(g.barcode, g.stock);

// ------------------------------------------------------------------ mutable in-memory state (orders)
export interface MockGtechOrder {
  id: string;
  reference: string;
  locationCode: string;
  status: "hold" | "cancelled" | "dispatched" | "delivered" | "returned";
  completed: boolean;
  items: { barcode: string; quantity: number; price: number }[];
  courier?: { name: string; trackingNumber: string };
  payload: unknown;
  createdAt: string;
}
interface State {
  orders: Map<string, MockGtechOrder>;
  seq: number;
}
const G = globalThis as unknown as { __mendeezGtechMock?: State };
export function gtechMockState(): State {
  return (G.__mendeezGtechMock ??= { orders: new Map(), seq: 1000 });
}

/** Units reserved (hold) or deducted (completed) at the E-Commerce location by mock orders. */
function ecomDeductions(): Map<string, number> {
  const d = new Map<string, number>();
  for (const o of gtechMockState().orders.values()) {
    if (o.status === "cancelled" || o.status === "returned" || o.locationCode !== ECOMMERCE_LOCATION_CODE) continue;
    for (const i of o.items) {
      const k = normalizeBarcode(i.barcode);
      d.set(k, (d.get(k) ?? 0) + i.quantity);
    }
  }
  return d;
}

/** Stock rows for one location, as GTECH would return them (raw barcodes, only rows with a record at that location). */
export function mockLocationStock(locationCode: string): GtechStockRow[] {
  const known = DEFAULT_LOCATIONS.some((l) => l.code === locationCode);
  if (!known) throw new Error(`GTECH: unknown location ${locationCode}`);
  const ded = locationCode === ECOMMERCE_LOCATION_CODE ? ecomDeductions() : new Map<string, number>();
  const rows: GtechStockRow[] = [];
  for (const [barcode, stock] of BASE) {
    const base = stock[locationCode];
    if (base === undefined) continue;
    const quantity = Math.max(0, base - (ded.get(normalizeBarcode(barcode)) ?? 0));
    rows.push({ barcode, quantity });
  }
  return rows;
}
