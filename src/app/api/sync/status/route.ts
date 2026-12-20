import { guard, json } from "@/lib/api";
import { getStatus } from "@/lib/sync";

export const dynamic = "force-dynamic";

/** GET /api/sync/status -> {latest, runs[<=20]} */
export async function GET() {
  return guard("sync", async () => json(await getStatus()));
}
