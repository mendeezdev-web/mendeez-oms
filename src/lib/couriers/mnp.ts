/**
 * M&P (MNP Courier) integration. ALL endpoint paths, payload shapes and status mapping live in the
 * "API SPEC" block below so they are easy to fix once the client supplies the real docs.
 */
import { DEFAULT_PARCEL_WEIGHT_KG } from "../config";
import type { BookingResult, CourierClient } from "../contracts";
import { env, isMock } from "../env";
import type { Order, TrackingEvent, TrackingInfo } from "../types";
import { classifyStatusText, courierFetch, extractMessage } from "./http";
import { MNP_CITIES } from "./mnp-cities";
import { mockBook, mockCancel, mockTrack } from "./mock";

// ===================== API SPEC (assumptions – verify against real docs) =====================
const DEFAULT_BASE_URL = "https://mnpcourier.com/mycodapi";
const SERVICE_TYPE = "Overnight";
const PATHS = {
  book: "/api/Booking/InsertData", // POST { username,password, consigneeName,... } -> [{ isSuccess, message, orderReferenceId, consignmentNumber }]
  cancel: "/api/Booking/CancelBooking", // POST { username,password, consignmentNumber }
  track: "/api/Tracking/Track_Booked_Orders", // POST { username,password, consignmentNumber } -> [{ ... trackingHistory:[...] }]
};
function creds() {
  return { username: env("MNP_USERNAME") ?? "", password: env("MNP_PASSWORD") ?? "" };
}
function buildBookBody(order: Order) {
  const pieces = order.items.reduce((n, i) => n + i.quantity, 0) || 1;
  const details = order.items.map((i) => `${i.quantity} x ${i.title}${i.variantTitle ? ` (${i.variantTitle})` : ""}`).join(", ");
  return {
    ...creds(),
    consigneeName: order.customerName,
    consigneeAddress: order.address,
    consigneeMobNo: order.phone,
    consigneeEmail: order.email ?? "",
    destinationCityName: order.city,
    pieces,
    weight: DEFAULT_PARCEL_WEIGHT_KG,
    codAmount: order.payment === "COD" ? Math.round(order.codAmount) : 0,
    custRefNo: order.id,
    productDetails: details.slice(0, 500),
    service: SERVICE_TYPE,
    fragile: "No",
    remarks: (order.comment || "").slice(0, 250),
    insuranceValue: 0,
  };
}
function first(res: any): any {
  return Array.isArray(res) ? res[0] : res;
}
function isSuccess(r: any): boolean {
  const v = r?.isSuccess ?? r?.IsSuccess ?? r?.success;
  return v === true || String(v).toLowerCase() === "true";
}
function parseTracking(r: any): string | undefined {
  const v = r?.consignmentNumber ?? r?.consignment_no ?? r?.ConsignmentNumber ?? r?.trackingNumber ?? r?.orderReferenceId;
  return v ? String(v) : undefined;
}
function parseTrack(tn: string, res: any): TrackingInfo {
  const r = first(res) ?? {};
  const hist: any[] = r.trackingHistory ?? r.TrackingHistory ?? r.history ?? [];
  const events: TrackingEvent[] = hist
    .map((h) => ({
      at: toIso(h.date ?? h.Date ?? h.datetime ?? h.statusDate),
      status: String(h.status ?? h.Status ?? h.statusName ?? ""),
      location: h.location ?? h.Location ?? h.city ?? undefined,
      note: h.remarks ?? h.Remarks ?? undefined,
    }))
    .sort((a, b) => b.at.localeCompare(a.at));
  const statusText = String(r.currentStatus ?? r.status ?? r.Status ?? events[0]?.status ?? "Unknown");
  return { trackingNumber: tn, courier: "mnp", state: classifyStatusText(statusText), statusText, events };
}
function toIso(v: unknown): string {
  const d = v ? new Date(String(v)) : new Date(0);
  return isNaN(d.getTime()) ? new Date(0).toISOString() : d.toISOString();
}
// ============================================================================================

function base() {
  return (env("MNP_BASE_URL") ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
}

export const mnp: CourierClient = {
  id: "mnp",
  async listCities() {
    return MNP_CITIES;
  },

  async book(order: Order): Promise<BookingResult> {
    if (!order.city?.trim()) throw new Error("Missing city");
    if (!order.address?.trim()) throw new Error("Missing address");
    if (!order.customerName?.trim()) throw new Error("Missing customer name");
    if (!/^03\d{9}$/.test(order.phone ?? "")) throw new Error("Phone must be 03xxxxxxxxx");
    if (isMock("mnp")) return { trackingNumber: mockBook("mnp", order) };
    const res = await courierFetch<any>("mnp", base() + PATHS.book, { label: "M&P booking", creates: true, method: "POST", body: buildBookBody(order) });
    const r = first(res);
    const tn = parseTracking(r);
    if (!isSuccess(r) || !tn) throw new Error(`M&P booking failed: ${extractMessage(r) || "no consignment number returned"}`);
    return { trackingNumber: tn, raw: r };
  },

  async cancel(trackingNumber: string): Promise<void> {
    if (isMock("mnp")) return mockCancel("mnp", trackingNumber);
    const res = await courierFetch<any>("mnp", base() + PATHS.cancel, {
      label: "M&P cancel",
      method: "POST",
      body: { ...creds(), consignmentNumber: trackingNumber },
    });
    const r = first(res);
    if (r && typeof r === "object" && "isSuccess" in r && !isSuccess(r)) throw new Error(`M&P cancel failed: ${extractMessage(r) || "unknown error"}`);
  },

  async track(trackingNumber: string): Promise<TrackingInfo> {
    if (isMock("mnp")) return mockTrack("mnp", trackingNumber);
    // POST (credentials stay out of the URL) but read-only, so safe to retry.
    const res = await courierFetch<any>("mnp", base() + PATHS.track, {
      label: "M&P tracking",
      method: "POST",
      body: { ...creds(), consignmentNumber: trackingNumber },
      retry: true,
    });
    const r = first(res);
    if (r && typeof r === "object" && "isSuccess" in r && !isSuccess(r) && !r.trackingHistory) throw new Error(`M&P tracking failed: ${extractMessage(r) || "unknown error"}`);
    return parseTrack(trackingNumber, res);
  },
};
