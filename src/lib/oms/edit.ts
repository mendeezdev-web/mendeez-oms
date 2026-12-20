/** PATCH /api/orders/[id] business logic. */
import { normalizePhone } from "../phone";
import { shopify } from "../shopify";
import { STAGES, STAGE_LABELS, type Order, type OrderItem, type OrderPatch } from "../types";
import { recheckInvIssue } from "./actions";
import { addEvent, computeTotals, getOrder, saveOrder } from "./repo";

/** Thrown with an HTTP status so the route can answer precisely. */
export class EditError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

const dispatchIdx = STAGES.indexOf("dispatched");
const editableStructure = (o: Order) => STAGES.indexOf(o.stage) < dispatchIdx;

function cleanItems(items: unknown, previous: OrderItem[]): OrderItem[] {
  if (!Array.isArray(items) || !items.length) throw new EditError("An order needs at least one item (cancel the order instead of removing everything)");
  return items.map((raw, i) => {
    const it = raw as Partial<OrderItem>;
    const n = i + 1;
    const title = String(it.title ?? "").trim();
    const barcode = String(it.barcode ?? it.sku ?? "").trim();
    const quantity = Number(it.quantity);
    const price = Number(it.price);
    if (!title) throw new EditError(`Item ${n}: title is required`);
    if (!barcode) throw new EditError(`Item ${n} (${title}): barcode/SKU is required`);
    if (!Number.isInteger(quantity) || quantity < 1) throw new EditError(`Item ${n} (${title}): quantity must be a whole number ≥ 1`);
    if (!Number.isFinite(price) || price < 0) throw new EditError(`Item ${n} (${title}): price must be a number ≥ 0`);
    // keep the last stock-check result only when the line itself is unchanged
    const prev = previous.find((p) => (it.lineItemId && p.lineItemId === it.lineItemId) || p.barcode === barcode);
    const same = prev && prev.barcode === barcode && prev.quantity === quantity;
    return {
      lineItemId: it.lineItemId,
      variantId: it.variantId,
      title,
      variantTitle: it.variantTitle,
      barcode,
      sku: it.sku,
      quantity,
      price,
      inStock: same ? prev.inStock : undefined,
      available: same ? prev.available : undefined,
    };
  });
}

const money = (n: unknown, label: string) => {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 0) throw new EditError(`${label} must be a number ≥ 0`);
  return Math.round(v * 100) / 100;
};

export interface PatchResult {
  order: Order;
  warnings: string[];
}

export async function patchOrder(id: string, patch: OrderPatch): Promise<PatchResult> {
  const order = await getOrder(id);
  if (!order) throw new EditError(`Order ${id} not found`, 404);

  const keys = Object.keys(patch).filter((k) => (patch as Record<string, unknown>)[k] !== undefined);
  const structural = keys.filter((k) => k !== "comment");
  if (structural.length && !editableStructure(order)) {
    throw new EditError(`Order is in "${STAGE_LABELS[order.stage]}" — only the comment can be edited after dispatch`, 409);
  }

  const next: Order = { ...order };
  const warnings: string[] = [];
  const changes: string[] = [];

  if (patch.customerName !== undefined && String(patch.customerName).trim() !== order.customerName) {
    next.customerName = String(patch.customerName).trim();
    changes.push("customer name");
  }
  if (patch.phone !== undefined) {
    const phone = normalizePhone(patch.phone);
    if (!phone) throw new EditError(`Invalid phone number "${patch.phone}" — use the 03xxxxxxxxx format`);
    if (phone !== order.phone) {
      next.phone = phone;
      changes.push("phone");
    }
  }
  if (patch.address !== undefined && String(patch.address).trim() !== order.address) {
    next.address = String(patch.address).trim();
    changes.push("address");
  }
  if (patch.city !== undefined && String(patch.city).trim() !== order.city) {
    next.city = String(patch.city).trim();
    changes.push("city");
  }
  if (!next.city) warnings.push("City is missing — select one from the courier city list before booking");
  if (patch.discount !== undefined && money(patch.discount, "Discount") !== order.discount) {
    next.discount = money(patch.discount, "Discount");
    changes.push("discount");
  }
  if (patch.shipping !== undefined && money(patch.shipping, "Shipping") !== order.shipping) {
    next.shipping = money(patch.shipping, "Shipping");
    changes.push("shipping");
  }

  let itemsChanged = false;
  if (patch.items !== undefined) {
    next.items = cleanItems(patch.items, order.items);
    itemsChanged = JSON.stringify(next.items.map((i) => [i.barcode, i.quantity, i.price, i.title])) !== JSON.stringify(order.items.map((i) => [i.barcode, i.quantity, i.price, i.title]));
    if (itemsChanged) {
      const t = computeTotals(next);
      if (t.total < 0) throw new EditError("Discount is larger than the order value");
      // Resolve the Shopify variant for swapped/new lines (UI drops variantId when the barcode changes).
      for (const it of next.items) {
        if (it.variantId) continue;
        const prev = order.items.find((p) => p.lineItemId && p.lineItemId === it.lineItemId && p.barcode === it.barcode);
        if (prev?.variantId) {
          it.variantId = prev.variantId;
          continue;
        }
        let v;
        try {
          v = await shopify.findVariantByBarcode(it.barcode);
        } catch (e) {
          throw new EditError(`Could not look up barcode ${it.barcode} in Shopify: ${e instanceof Error ? e.message : e}`, 502);
        }
        if (!v) throw new EditError(`No Shopify product variant found with barcode ${it.barcode} — nothing was saved`);
        it.variantId = v.variantId;
      }
      // Push to Shopify FIRST. On failure nothing is saved.
      try {
        await shopify.updateOrderItems(order, next.items);
      } catch (e) {
        throw new EditError(`Shopify could not update the order items: ${e instanceof Error ? e.message : e}`, 502);
      }
      changes.push("items");
    }
  }
  if (computeTotals(next).total < 0) throw new EditError("Discount is larger than the order value");

  const commentChanged = patch.comment !== undefined && String(patch.comment) !== order.comment;
  if (commentChanged) next.comment = String(patch.comment);

  if (!changes.length && !commentChanged) return { order, warnings };

  let saved = await saveOrder({ ...next, lastError: itemsChanged && order.stage === "inv_issue" ? undefined : next.lastError });
  if (changes.length) await addEvent(id, "edit", `Edited ${changes.join(", ")}`, { fields: changes });
  if (commentChanged) await addEvent(id, "comment", patch.comment ? `Comment: ${patch.comment}` : "Comment cleared", { previous: order.comment });

  // Items edited while in Inv Issue => re-check stock; moves to Confirmed automatically when everything is in stock.
  if (itemsChanged && saved.stage === "inv_issue") {
    try {
      const r = await recheckInvIssue(saved, "After item edit");
      saved = r.order;
      if (r.stage === "inv_issue") warnings.push(r.message);
    } catch (e) {
      const msg = `Items saved, but the stock re-check failed: ${e instanceof Error ? e.message : e}`;
      saved = await saveOrder({ ...saved, lastError: msg });
      warnings.push(msg);
    }
  }
  return { order: saved, warnings };
}
