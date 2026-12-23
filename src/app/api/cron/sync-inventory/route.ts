import { fail, guard, json } from "@/lib/api";
import { cronAuthorised } from "@/lib/cron-auth";
import { liveActionsOn } from "@/lib/live-actions";
import { CRON_MAX_SLICES, CRON_TIME_BUDGET_MS } from "@/lib/sync/constants";
import { runSlices } from "@/lib/sync";

export const dynamic = "force-dynamic";

/**
 * Cron entry (every 15 min). Starts a run or resumes the unfinished one and processes up to CRON_MAX_SLICES slices
 * (the plan phase counts as one) within CRON_TIME_BUDGET_MS. If the run is not finished, the next tick resumes it.
 * Auth: `Authorization: Bearer $CRON_SECRET`.
 */
async function handle(req: Request) {
  if (!cronAuthorised(req)) return fail("Unauthorized", 401);
  return guard("sync", async () => {
    if (!(await liveActionsOn())) return json({ skipped: "live actions are OFF" });
    const res = await runSlices("cron", { maxSlices: CRON_MAX_SLICES, timeBudgetMs: CRON_TIME_BUDGET_MS });
    return json(res);
  });
}
export const GET = handle;
export const POST = handle;

/** Hosting platforms stop a request after this many seconds. */
export const maxDuration = 300;
