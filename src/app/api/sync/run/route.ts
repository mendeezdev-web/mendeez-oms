import { fail, guard, json } from "@/lib/api";
import { dryRunProgress, runOneSlice } from "@/lib/sync";

export const dynamic = "force-dynamic";

/**
 * POST /api/sync/run  {dryRun?: boolean, trigger?: 'manual'}
 * Starts (or resumes) a run and processes ONE slice. Callers loop until `done` is true.
 * With dryRun:true nothing is written or persisted; the result is returned in `dryRun`.
 */
export async function POST(req: Request) {
  return guard("sync", async () => {
    const body = (await req.json().catch(() => ({}))) as { dryRun?: boolean; trigger?: string };
    if (body.trigger !== undefined && body.trigger !== "manual") return fail("Only trigger 'manual' is allowed here", 400);
    if (body.dryRun) return json(await dryRunProgress());
    return json(await runOneSlice("manual"));
  });
}

/** Hosting platforms stop a request after this many seconds. */
export const maxDuration = 300;
