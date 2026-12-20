/** Live tracking with a short in-memory cache (~20s). */
import { getCourier } from "../couriers";
import { logEvent } from "../log";
import type { TrackingInfo } from "../types";
import { getOrder } from "./repo";

const TTL_MS = 20_000;
const g = globalThis as unknown as { __omsTrackCache?: Map<string, { at: number; info: TrackingInfo }> };
const cache = () => (g.__omsTrackCache ??= new Map());

export class TrackingError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function getTracking(orderId: string): Promise<TrackingInfo> {
  const order = await getOrder(orderId);
  if (!order) throw new TrackingError(`Order ${orderId} not found`, 404);
  if (!order.trackingNumber || !order.courier) throw new TrackingError("This order has no tracking number yet", 404);
  const key = `${order.courier}:${order.trackingNumber}`;
  const hit = cache().get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.info;
  try {
    const info = await getCourier(order.courier).track(order.trackingNumber);
    const c = cache();
    c.set(key, { at: Date.now(), info });
    if (c.size > 500) for (const k of [...c.keys()].slice(0, 100)) c.delete(k);
    return info;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await logEvent("error", order.courier, `Tracking failed for order ${order.id} (${order.trackingNumber}): ${msg}`);
    throw new TrackingError(`Courier tracking unavailable: ${msg}`, 502);
  }
}
