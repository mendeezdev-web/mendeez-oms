import { fail, guard, json } from "@/lib/api";
import { countByStage, listOrders, ORDER_FILTER_KEYS, type OrderFilterKey } from "@/lib/oms/repo";
import { withTypedCities } from "@/lib/oms/typed-city";
import { STAGES, type OrdersListResponse, type Stage } from "@/lib/types";

export async function GET(req: Request) {
  return guard("oms", async () => {
    const sp = new URL(req.url).searchParams;
    const stageParam = sp.get("stage");
    let stage: Stage | undefined;
    if (stageParam && stageParam !== "all") {
      if (!(STAGES as readonly string[]).includes(stageParam)) return fail(`Unknown stage '${stageParam}'`);
      stage = stageParam as Stage;
    }
    const limit = Math.min(Math.max(parseInt(sp.get("limit") ?? "50", 10) || 50, 1), 200);
    const offset = Math.max(parseInt(sp.get("offset") ?? "0", 10) || 0, 0);
    const q = sp.get("q") ?? undefined;
    const filters: OrderFilterKey[] = [];
    for (const key of (sp.get("filter") ?? "").split(",").map((k) => k.trim()).filter(Boolean)) {
      if (!(ORDER_FILTER_KEYS as readonly string[]).includes(key)) return fail(`Unknown filter '${key}'`);
      if (!filters.includes(key as OrderFilterKey)) filters.push(key as OrderFilterKey);
    }

    const [{ orders, total }, counts] = await Promise.all([listOrders({ stage, q, limit, offset, filters }), countByStage(q)]);
    const body: OrdersListResponse = { orders: await withTypedCities(orders), total, counts };
    return json(body);
  });
}
