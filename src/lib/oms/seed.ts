/** Demo seed: in mock mode, the very first order listing on an empty table runs the backup sync so there is data to play with. */
import { isMock } from "../env";
import { logEvent } from "../log";
import { runOrdersSync } from "./intake";
import { countOrders } from "./repo";

const g = globalThis as unknown as { __omsSeedTried?: boolean };

export async function maybeSeedDemo(): Promise<void> {
  if (g.__omsSeedTried || !isMock("shopify")) return;
  g.__omsSeedTried = true;
  try {
    if ((await countOrders()) === 0) await runOrdersSync();
  } catch (e) {
    await logEvent("warn", "oms", `Demo seed failed: ${e instanceof Error ? e.message : e}`);
  }
}
