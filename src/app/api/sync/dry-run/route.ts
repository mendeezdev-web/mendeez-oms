import { guard, json } from "@/lib/api";
import { computeDryRun } from "@/lib/sync";

export const dynamic = "force-dynamic";
/** Loading all GTECH locations can take over a minute. */
export const maxDuration = 300;

/** GET /api/sync/dry-run -> what the next sync would change (no writes, nothing persisted). */
export async function GET() {
  return guard("sync", async () => json(await computeDryRun()));
}
