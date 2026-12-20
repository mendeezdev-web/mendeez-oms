import { fail, guard, json } from "@/lib/api";
import { cronAuthorised } from "@/lib/cron-auth";
import { refreshAllTracking } from "@/lib/oms/actions";
import { runOrdersSync } from "@/lib/oms/intake";

async function handle(req: Request) {
  return guard("sync", async () => {
    if (!cronAuthorised(req)) return fail("Unauthorized", 401);
    const sync = await runOrdersSync();
    // Also advance Pending Shipment orders automatically from courier status (bounded per run).
    let tracking: Awaited<ReturnType<typeof refreshAllTracking>> | { error: string } | undefined;
    try {
      tracking = await refreshAllTracking(25);
    } catch (e) {
      tracking = { error: e instanceof Error ? e.message : String(e) };
    }
    return json({ fetched: sync.fetched, inserted: sync.inserted, tracking });
  });
}
export const GET = handle;
export const POST = handle;

/** Hosting platforms stop a request after this many seconds. */
export const maxDuration = 120;
