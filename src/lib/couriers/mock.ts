/** In-memory mock shipments shared by both couriers (stored on globalThis so it survives HMR / module duplication). */
import type { CourierId, Order, TrackingEvent, TrackingInfo } from "../types";

interface MockShipment {
  trackingNumber: string;
  courier: CourierId;
  orderRef: string;
  city: string;
  bookedAt: number;
  cancelledAt?: number;
}
const g = globalThis as unknown as { __courierMockShipments?: Map<string, MockShipment> };
function shipments() {
  return (g.__courierMockShipments ??= new Map<string, MockShipment>());
}

export const MOCK_IN_TRANSIT_AFTER_MS = 60_000;
export const MOCK_DELIVERED_AFTER_MS = 180_000;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function digits(seed: string, n: number): string {
  let out = "";
  let h = hash(seed);
  while (out.length < n) {
    out += String(h).padStart(10, "0");
    h = hash(out + seed);
  }
  return out.slice(0, n);
}

/** Deterministic per order, but a re-book of the same order (after cancel) gets a fresh number. */
export function mockBook(courier: CourierId, order: Order): string {
  const prefix = courier === "postex" ? "PX" : "MNP";
  const n = courier === "postex" ? 10 : 9;
  let salt = 0;
  let tn: string;
  do {
    tn = prefix + digits(`${courier}:${order.id}:${salt++}`, n);
  } while (shipments().has(tn));
  shipments().set(tn, { trackingNumber: tn, courier, orderRef: order.id, city: order.city, bookedAt: Date.now() });
  return tn;
}

function get(courier: CourierId, tn: string): MockShipment {
  const s = shipments().get(tn);
  if (s) return s;
  // Unknown (e.g. dev server restarted): adopt it as freshly booked so demos keep working.
  const adopted: MockShipment = { trackingNumber: tn, courier, orderRef: "", city: "", bookedAt: Date.now() };
  shipments().set(tn, adopted);
  return adopted;
}

type Phase = "booked" | "in_transit" | "delivered" | "returned" | "cancelled";
function phase(s: MockShipment, now = Date.now()): Phase {
  if (s.cancelledAt) return "cancelled";
  const age = now - s.bookedAt;
  if (age >= MOCK_DELIVERED_AFTER_MS) return s.trackingNumber.endsWith("7") ? "returned" : "delivered";
  if (age >= MOCK_IN_TRANSIT_AFTER_MS) return "in_transit";
  return "booked";
}

export function mockCancel(courier: CourierId, tn: string): void {
  const s = get(courier, tn);
  const p = phase(s);
  if (p === "cancelled") return;
  if (p === "delivered" || p === "returned") throw new Error(`Shipment ${tn} is already ${p} and cannot be cancelled`);
  s.cancelledAt = Date.now();
}

export function mockTrack(courier: CourierId, tn: string): TrackingInfo {
  const s = get(courier, tn);
  const now = Date.now();
  const p = phase(s, now);
  const at = (ms: number) => new Date(ms).toISOString();
  const origin = courier === "postex" ? "PostEx Warehouse, Karachi" : "M&P Origin Hub, Karachi";
  const dest = s.city ? `${s.city} Hub` : "Destination Hub";
  const ev: TrackingEvent[] = [{ at: at(s.bookedAt), status: "Booked", location: "Merchant", note: "Shipment booked, awaiting pickup" }];
  const reachedTransit = now - s.bookedAt >= MOCK_IN_TRANSIT_AFTER_MS;
  if (reachedTransit) {
    ev.push({ at: at(s.bookedAt + 20_000), status: "Picked up", location: origin });
    ev.push({ at: at(s.bookedAt + MOCK_IN_TRANSIT_AFTER_MS), status: "In transit", location: dest, note: "On the way to destination" });
  }
  if (p === "delivered") ev.push({ at: at(s.bookedAt + MOCK_DELIVERED_AFTER_MS), status: "Delivered", location: s.city || undefined, note: "Delivered to consignee" });
  if (p === "returned") {
    ev.push({ at: at(s.bookedAt + MOCK_DELIVERED_AFTER_MS - 30_000), status: "Delivery attempt failed", location: s.city || undefined, note: "Consignee refused / unreachable" });
    ev.push({ at: at(s.bookedAt + MOCK_DELIVERED_AFTER_MS), status: "Returned to shipper", location: origin });
  }
  if (p === "cancelled") ev.push({ at: at(s.cancelledAt!), status: "Cancelled", note: "Shipment cancelled by merchant" });
  const statusText: Record<Phase, string> = {
    booked: "Booked",
    in_transit: "In transit",
    delivered: "Delivered",
    returned: "Returned to shipper",
    cancelled: "Cancelled",
  };
  return { trackingNumber: tn, courier, state: p, statusText: statusText[p], events: ev.reverse() };
}
