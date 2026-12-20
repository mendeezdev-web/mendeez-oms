/**
 * PostEx integration. ALL endpoint paths, payload shapes and status mapping live in the
 * "API SPEC" block below so they are easy to fix once the client supplies the real docs.
 */
import { DEFAULT_PARCEL_WEIGHT_KG } from "../config";
import type { BookingResult, CourierClient } from "../contracts";
import { env, isMock } from "../env";
import { isValidPhone } from "../phone";
import type { Order, TrackingEvent, TrackingInfo } from "../types";
import { findCityMatch } from "./cities";
import { classifyStatusText, CourierUncertainError, courierFetch, extractMessage } from "./http";
import { mockBook, mockCancel, mockTrack } from "./mock";

// ===================== API SPEC (assumptions – verify against real docs) =====================
const DEFAULT_BASE_URL = "https://api.postex.pk/services/integration/api";
const AUTH_HEADER = "token";
const PATHS = {
  cities: "/order/v1/get-operational-city", // GET  -> { statusCode, dist: [{ operationalCityName, isDeliveryCity, ... }] }
  create: "/order/v3/create-order", // POST -> { statusCode:"200", statusMessage, dist:{ trackingNumber, orderStatus } }
  cancel: "/order/v1/cancel-order", // PUT  body { trackingNumber } -> { statusCode, statusMessage }
  track: (tn: string) => `/order/v1/track-order/${encodeURIComponent(tn)}`, // GET -> { dist:{ transactionStatusHistory:[...] } }
};
/** Build the create-order body from our order. */
function buildCreateBody(order: Order, city: string) {
  const items = order.items.reduce((n, i) => n + i.quantity, 0) || 1;
  const detail = order.items.map((i) => `${i.quantity} x ${i.title}${i.variantTitle ? ` (${i.variantTitle})` : ""}`).join(", ");
  return {
    cityName: city,
    customerName: order.customerName,
    customerPhone: order.phone,
    deliveryAddress: order.address,
    invoiceDivision: 1,
    invoicePayment: String(order.payment === "COD" ? Math.round(order.codAmount) : 0),
    items,
    orderDetail: detail.slice(0, 500),
    orderRefNumber: order.id,
    orderType: "Normal",
    transactionNotes: (order.comment || `Order ${order.id}`).slice(0, 250),
    weight: DEFAULT_PARCEL_WEIGHT_KG,
    // pickupAddressCode: env("POSTEX_PICKUP_ADDRESS_CODE"), // optional, added below when configured
  };
}
/** Extract the tracking number from a create-order response. */
function parseTracking(res: any): string | undefined {
  return res?.dist?.trackingNumber ?? res?.dist?.TrackingNumber ?? res?.trackingNumber;
}
/** PostEx transaction status codes (from its docs as best known) → our state. Text is used as fallback. */
const STATUS_CODE_MAP: Record<string, TrackingInfo["state"]> = {
  "0001": "booked", // At Merchant's Warehouse
  "0002": "returned", // Returned (RTO)
  "0003": "in_transit", // At PostEx Warehouse
  "0004": "in_transit", // Package on Route
  "0005": "delivered", // Delivered
  "0006": "returned", // Returned
  "0007": "returned", // Returned
  "0008": "in_transit", // Delivery Under Review
  "0013": "in_transit", // Attempt Made
};
function mapState(code: string | undefined, text: string): TrackingInfo["state"] {
  const t = text.toLowerCase();
  if (/cancel/.test(t)) return "cancelled";
  if (code && STATUS_CODE_MAP[code]) return STATUS_CODE_MAP[code];
  return classifyStatusText(text);
}
function parseTrack(tn: string, res: any): TrackingInfo {
  const d = res?.dist ?? {};
  const hist: any[] = d.transactionStatusHistory ?? [];
  const events: TrackingEvent[] = hist
    .map((h) => ({
      at: toIso(h.modifiedDatetime ?? h.date),
      status: String(h.transactionStatusMessage ?? h.status ?? ""),
      note: h.transactionStatusMessageCode ? `Code ${h.transactionStatusMessageCode}` : undefined,
    }))
    .sort((a, b) => b.at.localeCompare(a.at));
  const latest = events[0];
  const latestCode = hist.length
    ? String([...hist].sort((a, b) => toIso(b.modifiedDatetime ?? b.date).localeCompare(toIso(a.modifiedDatetime ?? a.date)))[0].transactionStatusMessageCode ?? "")
    : String(d.transactionStatusMessageCode ?? "");
  const statusText = String(d.transactionStatus ?? latest?.status ?? "Unknown");
  return { trackingNumber: tn, courier: "postex", state: mapState(latestCode || undefined, statusText), statusText, events };
}
function toIso(v: unknown): string {
  const d = v ? new Date(String(v)) : new Date(0);
  return isNaN(d.getTime()) ? new Date(0).toISOString() : d.toISOString();
}
// ============================================================================================

/** Realistic subset of PostEx's list for mock/demo. */
export const MOCK_POSTEX_CITIES = [
  "Karachi", "Lahore", "Islamabad", "Rawalpindi", "Faisalabad", "Multan", "Peshawar", "Quetta", "Hyderabad", "Sialkot",
  "Gujranwala", "Gujrat", "Sargodha", "Bahawalpur", "Sukkur", "Larkana", "Mardan", "Abbottabad", "Sheikhupura", "Jhelum",
  "Rahim Yar Khan", "Sahiwal", "Okara", "Dera Ghazi Khan", "Mirpur Khas", "Nawabshah", "Kasur", "Mingora", "Muzaffarabad",
  "Wah Cantt", "Chiniot", "Hafizabad", "Sadiqabad", "Burewala", "Jacobabad", "Khuzdar", "Attock", "Jhang", "Kohat", "Bannu",
];

const CITY_TTL_MS = 30 * 60 * 1000;
const g = globalThis as unknown as { __postexCities?: { at: number; list: string[] } };

function base() {
  return (env("POSTEX_BASE_URL") ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
}
function authHeaders() {
  return { [AUTH_HEADER]: env("POSTEX_API_TOKEN") ?? "" };
}

async function listCities(): Promise<string[]> {
  if (isMock("postex")) return MOCK_POSTEX_CITIES;
  const cached = g.__postexCities;
  if (cached && Date.now() - cached.at < CITY_TTL_MS) return cached.list;
  try {
    const res = await courierFetch<any>("postex", base() + PATHS.cities, { label: "PostEx city list", headers: authHeaders(), retry: true });
    const rows: any[] = res?.dist ?? res?.data ?? [];
    const list = rows
      .filter((r) => r?.isDeliveryCity !== false && r?.isDeliveryCity !== "No")
      .map((r) => String(r.operationalCityName ?? r.cityName ?? r.name ?? "").trim())
      .filter(Boolean);
    if (!list.length) throw new Error(`PostEx city list returned no cities${extractMessage(res) ? ": " + extractMessage(res) : ""}`);
    const sorted = [...new Set(list)].sort((a, b) => a.localeCompare(b));
    g.__postexCities = { at: Date.now(), list: sorted };
    return sorted;
  } catch (e) {
    if (cached) return cached.list; // serve stale rather than fail
    throw e;
  }
}

function validate(order: Order, cities: string[]): string {
  if (!order.city?.trim()) throw new Error("Missing city");
  const city = findCityMatch(order.city, cities);
  if (!city) throw new Error(`City '${order.city}' is not in PostEx's city list`);
  if (!isValidPhone(order.phone ?? "")) throw new Error("Phone must be 03xxxxxxxxx");
  if (!order.address?.trim()) throw new Error("Missing address");
  if (!order.customerName?.trim()) throw new Error("Missing customer name");
  return city;
}

export const postex: CourierClient = {
  id: "postex",
  listCities,

  async book(order: Order): Promise<BookingResult> {
    const city = validate(order, await listCities());
    if (isMock("postex")) return { trackingNumber: mockBook("postex", order) };
    const body = buildCreateBody(order, city);
    const pickup = env("POSTEX_PICKUP_ADDRESS_CODE");
    const res = await courierFetch<any>("postex", base() + PATHS.create, {
      label: "PostEx booking",
      creates: true,
      method: "POST",
      headers: authHeaders(),
      body: pickup ? { ...body, pickupAddressCode: pickup } : body,
    });
    const tn = parseTracking(res);
    const code = String(res?.statusCode ?? "200");
    if (code === "200" && !tn) throw new CourierUncertainError("PostEx booking", "success reply without a tracking number");
    if (!tn || code !== "200") throw new Error(`PostEx booking failed: ${extractMessage(res) || "no tracking number returned"}`);
    return { trackingNumber: String(tn), raw: res };
  },

  async cancel(trackingNumber: string): Promise<void> {
    if (isMock("postex")) return mockCancel("postex", trackingNumber);
    const res = await courierFetch<any>("postex", base() + PATHS.cancel, {
      label: "PostEx cancel",
      method: "PUT",
      headers: authHeaders(),
      body: { trackingNumber },
    });
    const code = String(res?.statusCode ?? "200");
    if (code !== "200") throw new Error(`PostEx cancel failed: ${extractMessage(res) || "unknown error"}`);
  },

  async track(trackingNumber: string): Promise<TrackingInfo> {
    if (isMock("postex")) return mockTrack("postex", trackingNumber);
    const res = await courierFetch<any>("postex", base() + PATHS.track(trackingNumber), {
      label: "PostEx tracking",
      headers: authHeaders(),
      retry: true,
    });
    if (res?.statusCode && String(res.statusCode) !== "200") throw new Error(`PostEx tracking failed: ${extractMessage(res) || "unknown error"}`);
    return parseTrack(trackingNumber, res);
  },
};
