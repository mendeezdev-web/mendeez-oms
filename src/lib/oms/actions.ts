/** Stage transitions / bulk actions. Every id is processed independently: one failure never stops the rest. */
import { assertLiveActions, liveActionsOn } from "../live-actions";
import { getCourier } from "../couriers";
import { gtech } from "../gtech";
import { logEvent, type LogSource } from "../log";
import { withLock } from "../lock";
import { isValidPhone } from "../phone";
import { getPolicy } from "../settings";
import { shopify } from "../shopify";
import { getStore } from "../store";
import { COURIERS } from "../config";
import {
  COURIER_LABELS,
  STAGE_LABELS,
  type ActionRequest,
  type ActionResponse,
  type ActionResult,
  type CourierId,
  type Order,
  type OrderAction,
  type Stage,
} from "../types";
import { addEvent, getOrder, saveOrder } from "./repo";
import { checkItemsStock, clearStockCache } from "./stock";

const FINAL: Stage[] = ["delivered", "returned", "cancelled"];
const ALLOWED_FROM: Record<OrderAction, Stage[]> = {
  approve: ["pending"],
  recheck: ["inv_issue"],
  cancel: ["pending", "inv_issue", "confirmed", "courier_booking", "approval", "dispatched", "pending_shipment"],
  to_booking: ["confirmed"],
  book: ["courier_booking"],
  approve_booking: ["approval"],
  dispatch: ["dispatched"],
  refresh_tracking: ["pending_shipment"],
};
const CONCURRENCY = 3;

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Thrown for problems that are the user's to fix (wrong stage etc.) – not logged as system errors. */
class Rejected extends Error {}
const UNCERTAIN = "UNCERTAIN:";

interface Outcome {
  message: string;
  stage: Stage;
}

async function moveTo(order: Order, stage: Stage, message: string, extra: Partial<Order> = {}): Promise<Order> {
  const from = order.stage;
  const saved = await saveOrder({ ...order, ...extra, stage });
  await addEvent(order.id, "stage", `${STAGE_LABELS[from]} → ${STAGE_LABELS[stage]}: ${message}`, { from, to: stage });
  return saved;
}

// ---------------------------------------------------------------------------------------------
// Stock check (approve / recheck / after item edit in inv_issue)
// ---------------------------------------------------------------------------------------------
export async function runStockCheck(order: Order, verb = "Stock check"): Promise<Outcome & { order: Order }> {
  if (!order.items.length) throw new Rejected("Order has no items");
  const check = await checkItemsStock(order.items); // throws if any GTECH location fails -> order unchanged
  if (check.allInStock) {
    const saved = await moveTo(order, "confirmed", `${verb}: all ${order.items.length} item(s) in stock`, { items: check.items, lastError: undefined });
    return { order: saved, stage: "confirmed", message: "All items in stock — moved to Confirmed Orders" };
  }
  const detail = check.shortages.join("; ");
  const saved = await moveTo(order, "inv_issue", `${verb}: out of stock — ${detail}`, { items: check.items, lastError: `Out of stock: ${detail}` });
  return { order: saved, stage: "inv_issue", message: `Inventory issue — ${detail}` };
}

/** Re-check an order in inv_issue; used by the recheck action and after item edits. */
export async function recheckInvIssue(order: Order, verb = "Re-check"): Promise<Outcome & { order: Order }> {
  if (!order.items.length) throw new Rejected("Order has no items");
  const check = await checkItemsStock(order.items);
  if (check.allInStock) {
    const saved = await moveTo(order, "confirmed", `${verb}: all items now in stock`, { items: check.items, lastError: undefined });
    return { order: saved, stage: "confirmed", message: "All items in stock — moved to Confirmed Orders" };
  }
  const detail = check.shortages.join("; ");
  const saved = await saveOrder({ ...order, items: check.items, lastError: `Out of stock: ${detail}` });
  return { order: saved, stage: "inv_issue", message: `Still short — ${detail}` };
}

// ---------------------------------------------------------------------------------------------
// Individual actions. Each throws on failure (caught per order by runActions).
// ---------------------------------------------------------------------------------------------
async function doCancel(order: Order): Promise<Outcome> {
  await assertLiveActions(); // a cancel must reach the courier, GTECH and Shopify, or not happen at all
  const warnings: string[] = [];
  let working = order;

  // 1. Courier booking — failure blocks the cancel so the team can retry.
  if (order.courier && order.trackingNumber && order.courierStatus !== "cancelled") {
    try {
      await getCourier(order.courier).cancel(order.trackingNumber);
    } catch (e) {
      throw new Error(`${COURIER_LABELS[order.courier]} booking ${order.trackingNumber} could not be cancelled: ${errMsg(e)}`);
    }
    working = await saveOrder({ ...working, courierStatus: "cancelled" });
    await addEvent(order.id, "booking", `${COURIER_LABELS[order.courier]} booking ${order.trackingNumber} cancelled`);
  }
  // 2. GTECH order (releases the hold) and 3. Shopify — failures here are reported but don't block.
  if (order.gtechOrderId) {
    try {
      await gtech.updateOrderStatus(order.gtechOrderId, "cancelled");
    } catch (e) {
      warnings.push(`GTECH order ${order.gtechOrderId} was not cancelled: ${errMsg(e)}`);
    }
  }
  try {
    await shopify.cancelOrder(order.shopifyOrderId);
  } catch (e) {
    warnings.push(`Shopify order was not cancelled: ${errMsg(e)}`);
  }
  for (const w of warnings) await logEvent("error", "oms", `Cancel order ${order.id}: ${w}`);
  const warn = warnings.length ? ` Warning: ${warnings.join(" | ")}` : "";
  await moveTo(working, "cancelled", `Order cancelled.${warn}`, { lastError: warnings.length ? warnings.join(" | ") : undefined });
  return { stage: "cancelled", message: `Order cancelled.${warn}` };
}

async function doBook(order: Order, courierId: CourierId | undefined, confirmRetry?: boolean): Promise<Outcome> {
  // Never double-book.
  if (order.trackingNumber && order.courier) {
    await moveTo(order, "approval", `Already booked with ${COURIER_LABELS[order.courier]} (${order.trackingNumber})`, { lastError: undefined });
    return { stage: "approval", message: `Already booked with ${COURIER_LABELS[order.courier]} — tracking ${order.trackingNumber}` };
  }
  const id = courierId ?? order.courier;
  if (!id || !COURIERS.includes(id)) throw new Rejected("Select a courier (PostEx) before booking");
  // A previous attempt got no clear answer: the courier may already hold a booking. A person must check first.
  if (order.lastError?.startsWith(UNCERTAIN) && !confirmRetry) {
    throw new Rejected(`${UNCERTAIN} the last attempt got no clear answer from the courier, so a booking may already exist. Check the courier portal for this order and cancel it there if it exists, then choose "Book anyway".`);
  }
  const problems: string[] = [];
  if (!order.city) problems.push("city is missing");
  if (!isValidPhone(order.phone)) problems.push("phone must be in 03xxxxxxxxx format");
  if (!order.address.trim()) problems.push("address is missing");
  if (!order.items.length) problems.push("order has no items");
  if (problems.length) throw new Rejected(`Cannot book: ${problems.join(", ")}`);

  const result = await getCourier(id).book(order);
  if (!result.trackingNumber) throw new Error(`${COURIER_LABELS[id]} did not return a tracking number`);
  const patch: Partial<Order> = { courier: id, trackingNumber: result.trackingNumber, courierStatus: "booked", lastError: undefined };
  try {
    await moveTo(order, "approval", `Booked with ${COURIER_LABELS[id]}, tracking ${result.trackingNumber}`, patch);
  } catch (e) {
    // The booking exists at the courier: make sure the tracking number is never lost.
    await logEvent("error", "oms", `Order ${order.id} booked with ${id} (tracking ${result.trackingNumber}) but saving failed: ${errMsg(e)}`, { tracking: result.trackingNumber });
    await moveTo(order, "approval", `Booked with ${COURIER_LABELS[id]}, tracking ${result.trackingNumber}`, patch);
  }
  await addEvent(order.id, "booking", `${COURIER_LABELS[id]} booking created: ${result.trackingNumber}`, { courier: id, tracking: result.trackingNumber });
  return { stage: "approval", message: `Booked with ${COURIER_LABELS[id]} — tracking ${result.trackingNumber}` };
}

async function doDispatch(order: Order): Promise<Outcome> {
  if (!order.courier || !order.trackingNumber) throw new Rejected("Order has no courier booking / tracking number");
  const policy = await getPolicy();
  let working = order;

  // Create the GTECH order + stock hold (at dispatch ONLY). Persist the id immediately so a retry never creates a second order.
  if (!working.gtechOrderId) {
    const { gtechOrderId } = await gtech.createOrder(working);
    working = await saveOrder({ ...working, gtechOrderId, gtechHoldCreated: true });
    await addEvent(order.id, "gtech", `GTECH order ${gtechOrderId} created (stock hold at E-Commerce location)`, { gtechOrderId });
  }
  await gtech.attachCourier(working.gtechOrderId!, order.courier, order.trackingNumber);
  try {
    await gtech.updateOrderStatus(working.gtechOrderId!, "dispatched");
  } catch (e) {
    await logEvent("warn", "gtech", `Order ${order.id}: GTECH status 'dispatched' not set: ${errMsg(e)}`);
  }
  if (policy.gtechCompleteAt === "dispatch" && !working.gtechCompleted) {
    await gtech.completeOrder(working.gtechOrderId!);
    working = await saveOrder({ ...working, gtechCompleted: true });
    await addEvent(order.id, "gtech", `GTECH order ${working.gtechOrderId} completed (stock deducted)`);
  }
  await moveTo(working, "pending_shipment", `Dispatched — GTECH order ${working.gtechOrderId}`, { lastError: undefined });
  return { stage: "pending_shipment", message: `Dispatched — GTECH order ${working.gtechOrderId} created` };
}

async function doRefreshTracking(order: Order): Promise<Outcome> {
  if (!order.courier || !order.trackingNumber) throw new Rejected("Order has no tracking number");
  const info = await getCourier(order.courier).track(order.trackingNumber);
  const statusText = info.statusText || info.state;
  if (info.state !== "delivered" && info.state !== "returned") {
    await saveOrder({ ...order, courierStatus: statusText, lastError: undefined });
    return { stage: order.stage, message: `Still with courier — ${statusText}` };
  }
  const policy = await getPolicy();
  let working = order;
  // GTECH first: if it fails the order stays in Pending Shipment and the next refresh retries (idempotent).
  if (!working.gtechOrderId) {
    await logEvent("warn", "oms", `Order ${order.id} reached '${info.state}' but has no GTECH order to update`);
  } else if (info.state === "delivered") {
    if (policy.gtechCompleteAt === "delivery" && !working.gtechCompleted) {
      await gtech.completeOrder(working.gtechOrderId);
      working = await saveOrder({ ...working, gtechCompleted: true });
      await addEvent(order.id, "gtech", `GTECH order ${working.gtechOrderId} completed (stock deducted)`);
    }
    await gtech.updateOrderStatus(working.gtechOrderId!, "delivered");
  } else {
    await gtech.updateOrderStatus(working.gtechOrderId, "returned");
  }
  const to: Stage = info.state === "delivered" ? "delivered" : "returned";
  await moveTo(working, to, `Courier status: ${statusText}`, { courierStatus: statusText, lastError: undefined });
  return { stage: to, message: to === "delivered" ? "Delivered to customer" : "Return delivered" };
}

async function execute(action: OrderAction, order: Order, req: ActionRequest): Promise<Outcome> {
  switch (action) {
    case "approve":
      return runStockCheck(order, "Approve");
    case "recheck":
      return recheckInvIssue(order);
    case "cancel":
      return doCancel(order);
    case "to_booking": {
      await moveTo(order, "courier_booking", "Sent to courier booking", { lastError: undefined });
      return { stage: "courier_booking", message: "Moved to Courier Booking" };
    }
    case "book":
      return doBook(order, req.courier, req.confirmRetry);
    case "approve_booking": {
      await moveTo(order, "dispatched", "Booking approved for dispatch", { lastError: undefined });
      return { stage: "dispatched", message: "Approved — moved to Dispatched" };
    }
    case "dispatch":
      return doDispatch(order);
    case "refresh_tracking":
      return doRefreshTracking(order);
  }
}

function sourceFor(action: OrderAction, order: Order, req: ActionRequest): LogSource {
  if (action === "approve" || action === "recheck" || action === "dispatch") return "gtech";
  if (action === "book") return req.courier ?? order.courier ?? "oms";
  if (action === "cancel" || action === "refresh_tracking") return order.courier ?? "oms";
  return "oms";
}

/** One action at a time per order: a double click or two users can't both pass the stage check and repeat a courier/GTECH call. */
async function runOne(action: OrderAction, id: string, req: ActionRequest): Promise<ActionResult> {
  const r = await withLock(`order:${id}`, 120_000, () => runLocked(action, id, req));
  return r.busy ? { id, ok: false, message: "Another action is already running on this order. Wait a moment, then refresh." } : r.value;
}

async function runLocked(action: OrderAction, id: string, req: ActionRequest): Promise<ActionResult> {
  let order: Order | null = null;
  try {
    order = await getOrder(id);
    if (!order) return { id, ok: false, message: "Order not found" };
    const allowed = ALLOWED_FROM[action];
    if (!allowed.includes(order.stage)) {
      const where = allowed.map((s) => STAGE_LABELS[s]).join(" / ");
      const msg = FINAL.includes(order.stage)
        ? `Order is already ${STAGE_LABELS[order.stage]} — cannot ${action.replace("_", " ")}`
        : `Order is in "${STAGE_LABELS[order.stage]}" — this action only applies to orders in ${where}`;
      return { id, ok: false, message: msg, stage: order.stage };
    }
    const out = await execute(action, order, req);
    return { id, ok: true, message: out.message, stage: out.stage };
  } catch (e) {
    const message = errMsg(e);
    if (order) {
      // Show the failure on the order itself (stage unchanged) so the team can see it and retry.
      try {
        const fresh = (await getOrder(id)) ?? order;
        await saveOrder({ ...fresh, lastError: message });
        await addEvent(id, "error", `${action} failed: ${message}`, { action });
      } catch (inner) {
        console.error("[oms] could not record order error", id, inner);
      }
    }
    if (!(e instanceof Rejected)) await logEvent("error", order ? sourceFor(action, order, req) : "oms", `Order ${id} ${action} failed: ${message}`, { orderId: id, action });
    return { id, ok: false, message, stage: order?.stage };
  }
}

export async function runActions(req: ActionRequest): Promise<ActionResponse> {
  const ids = [...new Set((req.ids ?? []).map((i) => String(i).replace(/^#/, "").trim()).filter(Boolean))];
  if (req.action === "recheck") clearStockCache(); // explicit re-check always reads fresh GTECH stock
  const results: ActionResult[] = new Array(ids.length);
  let next = 0;
  const worker = async () => {
    while (next < ids.length) {
      const i = next++;
      results[i] = await runOne(req.action, ids[i], req).catch((e) => ({ id: ids[i], ok: false, message: errMsg(e) }));
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, ids.length) }, worker));
  return { results };
}

/** Auto tracking refresh for pending_shipment orders (used by the cron route). */
export async function refreshAllTracking(limit = 25): Promise<{ checked: number; moved: number; failed: number }> {
  if (!(await liveActionsOn())) return { checked: 0, moved: 0, failed: 0 };
  const rows = await getStore().list("orders", { eq: { stage: "pending_shipment" }, order: { column: "updated_at", ascending: true }, limit });
  const ids = rows.map((r) => String(r.id));
  if (!ids.length) return { checked: 0, moved: 0, failed: 0 };
  const { results } = await runActions({ action: "refresh_tracking", ids });
  return {
    checked: results.length,
    moved: results.filter((r) => r.ok && r.stage !== "pending_shipment").length,
    failed: results.filter((r) => !r.ok).length,
  };
}
