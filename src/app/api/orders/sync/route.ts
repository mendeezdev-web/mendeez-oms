import { guard, json } from "@/lib/api";
import { runOrdersSync } from "@/lib/oms/intake";

/** UI-triggered backup sync ("Sync now") – same logic as the cron, no secret required. */
export async function POST() {
  return guard("sync", async () => json(await runOrdersSync()));
}
