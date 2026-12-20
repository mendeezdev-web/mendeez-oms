import type { NextRequest } from "next/server";
import { guard, json } from "@/lib/api";
import { getStore } from "@/lib/store";
import { rowToOrder } from "@/lib/slips/order-row";
import type { Order } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_IDS = 300;

/** GET /api/slips?ids=1001,1002 -> { orders: Order[], missing: string[] } (orders keep the requested order). */
export async function GET(req: NextRequest) {
  return guard("oms", async () => {
    const ids = [
      ...new Set(
        (req.nextUrl.searchParams.get("ids") ?? "")
          .split(",")
          .map((s) => s.trim().replace(/^#/, ""))
          .filter(Boolean),
      ),
    ].slice(0, MAX_IDS);
    if (!ids.length) return json({ orders: [] as Order[], missing: [] as string[] });
    const rows = await getStore().list("orders", { in: { id: ids } });
    const byId = new Map(rows.map((r) => [String(r.id), rowToOrder(r)]));
    const orders = ids.map((id) => byId.get(id)).filter((o): o is Order => !!o);
    const missing = ids.filter((id) => !byId.has(id));
    return json({ orders, missing });
  });
}
