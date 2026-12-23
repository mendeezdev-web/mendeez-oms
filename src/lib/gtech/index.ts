/**
 * GTECH client. Needs GTECH_BASE_URL + GTECH_API_KEY (endpoint assumptions: ./http.ts and ./README.md).
 */
import { assertLiveActions } from "../live-actions";
import { logEvent } from "../log";
import type { GtechClient, GtechStockRow } from "../contracts";
import type { CourierId, Order } from "../types";
import {
  ENDPOINTS,
  GtechError,
  buildCourierBody,
  buildCreateOrderBody,
  buildStatusBody,
  fetchLocationStock,
  parseOrderId,
  request,
} from "./http";

export { GtechError } from "./http";

async function logged<T>(what: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    await logEvent("error", "gtech", `${what}: ${e instanceof Error ? e.message : String(e)}`);
    throw e;
  }
}

async function getLocationStock(locationCode: string): Promise<GtechStockRow[]> {
  return logged(`getLocationStock(${locationCode})`, async () => {
    return fetchLocationStock(locationCode);
  });
}

async function createOrder(order: Order): Promise<{ gtechOrderId: string }> {
  // Idempotent: never create a second GTECH order for the same OMS order.
  if (order.gtechOrderId) return { gtechOrderId: order.gtechOrderId };
  await assertLiveActions();
  return logged(`createOrder(${order.id})`, async () => {
    if (!order.items.length) throw new GtechError(`Order ${order.id} has no items`);
    const body = await request({
      endpoint: ENDPOINTS.createOrder,
      body: buildCreateOrderBody(order),
      retries: 2,
      retryOn: "safe", // POST is not idempotent: only retry on 429/503
      label: `createOrder ${order.id}`,
    });
    return { gtechOrderId: parseOrderId(body) };
  });
}

async function attachCourier(gtechOrderId: string, courier: CourierId, trackingNumber: string): Promise<void> {
  await assertLiveActions();
  return logged(`attachCourier(${gtechOrderId})`, async () => {
    await request({ endpoint: ENDPOINTS.attachCourier, id: gtechOrderId, body: buildCourierBody(courier, trackingNumber), label: `attachCourier ${gtechOrderId}` });
  });
}

async function updateOrderStatus(gtechOrderId: string, status: "cancelled" | "dispatched" | "delivered" | "returned"): Promise<void> {
  await assertLiveActions();
  return logged(`updateOrderStatus(${gtechOrderId}, ${status})`, async () => {
    await request({ endpoint: ENDPOINTS.updateStatus, id: gtechOrderId, body: buildStatusBody(status), label: `updateOrderStatus ${gtechOrderId}` });
  });
}

async function completeOrder(gtechOrderId: string): Promise<void> {
  await assertLiveActions();
  return logged(`completeOrder(${gtechOrderId})`, async () => {
    await request({ endpoint: ENDPOINTS.completeOrder, id: gtechOrderId, retries: 2, retryOn: "safe", label: `completeOrder ${gtechOrderId}` });
  });
}

export const gtech: GtechClient = { getLocationStock, createOrder, attachCourier, updateOrderStatus, completeOrder };
