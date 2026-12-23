/** Adds the city the customer typed in Shopify to orders that have no courier city. Display only, never saved. */
import { logEvent } from "../log";
import { gql } from "../shopify/graphql";
import type { Order } from "../types";

const TTL_MS = 10 * 60_000; // the orders list refreshes often; don't ask Shopify every time
const g = globalThis as unknown as { __omsTypedCities?: Map<string, { at: number; city: string }> };

export async function withTypedCities(orders: Order[]): Promise<Order[]> {
  const cache = (g.__omsTypedCities ??= new Map());
  const now = Date.now();
  const ids = orders
    .filter((o) => !o.city && o.shopifyOrderId.startsWith("gid://") && now - (cache.get(o.shopifyOrderId)?.at ?? 0) >= TTL_MS)
    .map((o) => o.shopifyOrderId);
  try {
    for (let i = 0; i < ids.length; i += 50) {
      const data = await gql(
        `query TypedCities($ids: [ID!]!) { nodes(ids: $ids) { ... on Order { id shippingAddress { city } billingAddress { city } } } }`,
        { ids: ids.slice(i, i + 50) },
        { maxAttempts: 2 }, // a slow Shopify must not hold up the orders list
      );
      for (const n of data.nodes ?? []) {
        if (n?.id) cache.set(n.id, { at: now, city: String(n.shippingAddress?.city || n.billingAddress?.city || "").trim() });
      }
    }
  } catch (e) {
    for (const id of ids) cache.set(id, { at: now, city: cache.get(id)?.city ?? "" }); // back off, don't log on every refresh
    await logEvent("warn", "shopify", `Could not read typed cities: ${e instanceof Error ? e.message : e}`);
  }
  return orders.map((o) => (o.city ? o : { ...o, shopifyCity: cache.get(o.shopifyOrderId)?.city }));
}
