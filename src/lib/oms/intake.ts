/** Order intake: Shopify webhook + scheduled backup sync. Idempotent – never duplicates, never clobbers progressed orders. */
import { getCourier } from "../couriers";
import { findCityMatch } from "../couriers/cities";
import { logEvent } from "../log";
import { getSetting, setSetting } from "../settings";
import { shopify } from "../shopify";
import type { Order } from "../types";
import { addEvent, getOrder, insertOrder, saveOrder } from "./repo";

const SYNC_KEY = "last_order_sync";
const OVERLAP_MS = 10 * 60_000;
const FIRST_RUN_DAYS = 3;

// ---- PostEx city list (cached in memory a few minutes; used only to pre-fill the city) ----
const g = globalThis as unknown as { __omsCities?: { at: number; list: string[] } };
async function postexCities(): Promise<string[]> {
  const c = g.__omsCities;
  if (c && Date.now() - c.at < 10 * 60_000) return c.list;
  const list = await getCourier("postex").listCities();
  g.__omsCities = { at: Date.now(), list };
  return list;
}

/** Pre-fill the city from the PostEx list; '' when there is no exact match (or the list is unavailable). */
async function prefillCity(order: Order): Promise<Order> {
  const raw = order.city;
  try {
    const match = raw ? findCityMatch(raw, await postexCities()) : null;
    return { ...order, city: match ?? "" };
  } catch (e) {
    await logEvent("warn", "oms", `City pre-fill skipped for order ${order.id}: ${e instanceof Error ? e.message : e}`);
    return { ...order, city: "" };
  }
}

export type IngestOutcome = "inserted" | "updated" | "skipped";

/**
 * Insert the order if missing. If it already exists:
 *  - progressed beyond 'pending' => nothing is touched;
 *  - still 'pending' and `fillExisting` => only EMPTY fields are filled (team edits are never overwritten).
 */
export async function ingestOrder(incoming: Order, opts: { fillExisting?: boolean } = {}): Promise<IngestOutcome> {
  const existing = await getOrder(incoming.id);
  if (!existing) {
    if (incoming.stage === "cancelled") return "skipped"; // already cancelled in Shopify – nothing to process
    const o = await prefillCity({ ...incoming, stage: "pending" });
    return (await insertOrder(o)) ? "inserted" : "skipped";
  }
  if (existing.stage !== "pending" || !opts.fillExisting) return "skipped";
  const filled: Order = { ...existing };
  const changed: string[] = [];
  const fill = <K extends "customerName" | "email" | "phone" | "address" | "city">(k: K, v: Order[K]) => {
    if (!filled[k] && v) {
      filled[k] = v;
      changed.push(k);
    }
  };
  const withCity = await prefillCity(incoming);
  fill("customerName", incoming.customerName);
  fill("email", incoming.email);
  fill("phone", incoming.phone);
  fill("address", incoming.address);
  fill("city", withCity.city);
  if (!changed.length) return "skipped";
  await saveOrder(filled);
  await addEvent(existing.id, "edit", `Filled missing fields from Shopify: ${changed.join(", ")}`);
  return "updated";
}

/** Shopify orders/create webhook body (raw JSON string, signature already verified). */
export async function ingestWebhookBody(rawBody: string): Promise<{ id: string; outcome: IngestOutcome }> {
  let order = shopify.mapOrder(JSON.parse(rawBody));
  try {
    order = await shopify.enrichBarcodes(order); // REST webhooks carry no barcode on line items
  } catch (e) {
    await logEvent("warn", "webhook", `Barcode enrichment failed for order ${order.id}, using SKU fallback: ${e instanceof Error ? e.message : e}`);
  }
  const outcome = await ingestOrder(order, { fillExisting: true });
  if (outcome === "inserted") await logEvent("info", "webhook", `Order ${order.id} received via webhook`);
  return { id: order.id, outcome };
}

/** Backup sync: fetch orders since the watermark (minus overlap) and insert only the missing ones. */
export async function runOrdersSync(): Promise<{ fetched: number; inserted: number; since: string }> {
  const startedAt = new Date();
  const last = await getSetting<string | null>(SYNC_KEY, null);
  const lastMs = last ? Date.parse(last) : NaN;
  const sinceMs = Number.isFinite(lastMs) ? lastMs - OVERLAP_MS : startedAt.getTime() - FIRST_RUN_DAYS * 86_400_000;
  const since = new Date(sinceMs).toISOString();

  let orders: Order[];
  try {
    orders = await shopify.fetchOrdersSince(since);
  } catch (e) {
    await logEvent("error", "sync", `Order backup sync failed to fetch from Shopify: ${e instanceof Error ? e.message : e}`);
    throw e;
  }

  let inserted = 0;
  let failed = 0;
  const seen = new Set<string>(); // updated_at filter also returns edited orders: dedupe, never overwrite
  for (const o of orders) {
    if (seen.has(o.id)) continue;
    seen.add(o.id);
    try {
      if ((await ingestOrder(o)) === "inserted") inserted++;
    } catch (e) {
      failed++;
      await logEvent("error", "sync", `Order ${o.id} could not be saved by backup sync: ${e instanceof Error ? e.message : e}`);
    }
  }
  // Only advance the watermark when every fetched order was handled, so failures are retried next run.
  if (!failed) await setSetting(SYNC_KEY, startedAt.toISOString());
  if (inserted || failed) await logEvent(failed ? "warn" : "info", "sync", `Order backup sync: fetched ${orders.length}, inserted ${inserted}, failed ${failed}`);
  return { fetched: orders.length, inserted, since };
}
