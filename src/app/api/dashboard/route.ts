import { guard, json } from "@/lib/api";
import { buildDashboard, mapSyncRow } from "@/lib/dashboard/compute";
import { maybeSeedDemo } from "@/lib/oms/seed";
import { getStore, type Row } from "@/lib/store";

export const dynamic = "force-dynamic";

const PAGE = 1000;
const MAX_ROWS = 20_000;
const COLUMNS = "id,stage,created_at,updated_at,total,payment,cod_amount,courier,city,last_error"; // not the wide `items` JSON
const CACHE_MS = 5_000; // many open tabs + live events share one computation
const cache = new Map<number, { at: number; body: unknown }>();

export async function GET(req: Request) {
  return guard("oms", async () => {
    const n = parseInt(new URL(req.url).searchParams.get("days") ?? "14", 10);
    const days = n === 30 ? 30 : 14;
    const hit = cache.get(days);
    if (hit && Date.now() - hit.at < CACHE_MS) return json(hit.body);

    await maybeSeedDemo();
    const store = getStore();

    // Page through the table (PostgREST caps a single response at ~1000 rows).
    const rows: Row[] = [];
    for (let offset = 0; offset < MAX_ROWS; offset += PAGE) {
      const page = await store.list("orders", { order: { column: "created_at", ascending: false }, then: { column: "id", ascending: false }, columns: COLUMNS, limit: PAGE, offset });
      rows.push(...page);
      if (page.length < PAGE) break;
    }

    let lastSync = null;
    try {
      const [run] = await store.list("sync_runs", { order: { column: "started_at", ascending: false }, limit: 1 });
      lastSync = mapSyncRow(run);
    } catch {
      /* sync_runs is optional for the dashboard */
    }

    const body = { ...buildDashboard(rows, lastSync, days), truncated: rows.length >= MAX_ROWS };
    cache.set(days, { at: Date.now(), body });
    return json(body);
  });
}
