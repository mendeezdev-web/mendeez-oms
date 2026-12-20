import { fail, guard, json } from "@/lib/api";
import { ACTION_PERMISSION } from "@/lib/auth/permissions";
import { isResponse, requirePermission } from "@/lib/auth/guard";
import { runActions } from "@/lib/oms/actions";
import { COURIERS } from "@/lib/config";
import type { ActionRequest, OrderAction } from "@/lib/types";

const ACTIONS: OrderAction[] = ["approve", "cancel", "recheck", "to_booking", "book", "approve_booking", "dispatch", "refresh_tracking"];

export async function POST(req: Request) {
  return guard("oms", async () => {
    let body: ActionRequest;
    try {
      body = (await req.json()) as ActionRequest;
    } catch {
      return fail("Invalid JSON body");
    }
    if (!body || !ACTIONS.includes(body.action)) return fail(`Unknown action '${body?.action}'`);
    if (!Array.isArray(body.ids) || !body.ids.length) return fail("Select at least one order");
    if (body.ids.length > 200) return fail("Too many orders in one request (max 200)");
    if (body.courier !== undefined && !COURIERS.includes(body.courier)) return fail(`Unknown courier '${body.courier}'`);
    const me = await requirePermission(req, ACTION_PERMISSION[body.action]);
    if (isResponse(me)) return me;
    return json(await runActions(body));
  });
}
