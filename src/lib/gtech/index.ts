/**
 * GTECH client. Real mode needs GTECH_BASE_URL + GTECH_API_KEY (endpoint assumptions: ./http.ts and ./README.md).
 * Otherwise runs on deterministic in-memory mock data (./mock-data.ts).
 * Dev aid: set GTECH_MOCK_FAIL_LOCATION=<location code> to make that location's stock call fail in mock mode.
 */
import { env, isMock } from "../env";
import { logEvent } from "../log";
import { ECOMMERCE_LOCATION_CODE } from "../config";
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
import { gtechMockState, mockLocationStock, type MockGtechOrder } from "./mock-data";

export { GtechError } from "./http";

async function logged<T>(what: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    await logEvent("error", "gtech", `${what}: ${e instanceof Error ? e.message : String(e)}`);
    throw e;
  }
}

function mockOrder(id: string): MockGtechOrder {
  const o = gtechMockState().orders.get(id);
  if (!o) throw new GtechError(`GTECH order ${id} not found`, 404);
  return o;
}

async function getLocationStock(locationCode: string): Promise<GtechStockRow[]> {
  return logged(`getLocationStock(${locationCode})`, async () => {
    if (isMock("gtech")) {
      if (env("GTECH_MOCK_FAIL_LOCATION") === locationCode) throw new GtechError(`GTECH stock fetch failed for location ${locationCode}: simulated failure`, 503);
      return mockLocationStock(locationCode);
    }
    return fetchLocationStock(locationCode);
  });
}

async function createOrder(order: Order): Promise<{ gtechOrderId: string }> {
  // Idempotent: never create a second GTECH order for the same OMS order.
  if (order.gtechOrderId) return { gtechOrderId: order.gtechOrderId };
  return logged(`createOrder(${order.id})`, async () => {
    if (!order.items.length) throw new GtechError(`Order ${order.id} has no items`);
    if (isMock("gtech")) {
      const st = gtechMockState();
      const dup = [...st.orders.values()].find((o) => o.reference === order.id && o.status !== "cancelled");
      if (dup) return { gtechOrderId: dup.id };
      const id = `GT-${++st.seq}`;
      const payload = buildCreateOrderBody(order);
      st.orders.set(id, {
        id,
        reference: order.id,
        locationCode: ECOMMERCE_LOCATION_CODE,
        status: "hold",
        completed: false,
        items: payload.items,
        courier: order.courier && order.trackingNumber ? { name: order.courier, trackingNumber: order.trackingNumber } : undefined,
        payload,
        createdAt: new Date().toISOString(),
      });
      return { gtechOrderId: id };
    }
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
  return logged(`attachCourier(${gtechOrderId})`, async () => {
    if (isMock("gtech")) {
      mockOrder(gtechOrderId).courier = { name: courier, trackingNumber };
      return;
    }
    await request({ endpoint: ENDPOINTS.attachCourier, id: gtechOrderId, body: buildCourierBody(courier, trackingNumber), label: `attachCourier ${gtechOrderId}` });
  });
}

async function updateOrderStatus(gtechOrderId: string, status: "cancelled" | "dispatched" | "delivered" | "returned"): Promise<void> {
  return logged(`updateOrderStatus(${gtechOrderId}, ${status})`, async () => {
    if (isMock("gtech")) {
      mockOrder(gtechOrderId).status = status;
      return;
    }
    await request({ endpoint: ENDPOINTS.updateStatus, id: gtechOrderId, body: buildStatusBody(status), label: `updateOrderStatus ${gtechOrderId}` });
  });
}

async function completeOrder(gtechOrderId: string): Promise<void> {
  return logged(`completeOrder(${gtechOrderId})`, async () => {
    if (isMock("gtech")) {
      const o = mockOrder(gtechOrderId);
      if (o.status === "cancelled") throw new GtechError(`GTECH order ${gtechOrderId} is cancelled and cannot be completed`);
      o.completed = true;
      return;
    }
    await request({ endpoint: ENDPOINTS.completeOrder, id: gtechOrderId, retries: 2, retryOn: "safe", label: `completeOrder ${gtechOrderId}` });
  });
}

export const gtech: GtechClient = { getLocationStock, createOrder, attachCourier, updateOrderStatus, completeOrder };
