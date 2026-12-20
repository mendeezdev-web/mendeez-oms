import { api } from "@/lib/fetcher";
import type {
  ActionRequest,
  ActionResponse,
  Order,
  OrderEvent,
  OrderPatch,
  TrackingInfo,
} from "@/lib/types";

export const PAGE_SIZE = 50;

export function patchOrder(id: string, patch: OrderPatch) {
  return api<{ order: Order }>(`/api/orders/${encodeURIComponent(id)}`, { method: "PATCH", json: patch });
}

export function fetchOrderDetail(id: string) {
  return api<{ order: Order; events: OrderEvent[] }>(`/api/orders/${encodeURIComponent(id)}`);
}

export function fetchTracking(id: string) {
  return api<TrackingInfo>(`/api/orders/${encodeURIComponent(id)}/tracking`);
}

export function postAction(body: ActionRequest) {
  return api<ActionResponse>("/api/orders/actions", { method: "POST", json: body });
}

export function syncShopify() {
  return api<{ fetched: number; inserted: number }>("/api/orders/sync", { method: "POST", json: {} });
}

export function slipsUrl(ids: string[]) {
  return `/print/slips?ids=${ids.map(encodeURIComponent).join(",")}`;
}
