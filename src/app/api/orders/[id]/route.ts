import { fail, guard, json } from "@/lib/api";
import { isResponse, requirePermission } from "@/lib/auth/guard";
import { EditError, patchOrder } from "@/lib/oms/edit";
import { getOrder, listEvents } from "@/lib/oms/repo";
import { withTypedCities } from "@/lib/oms/typed-city";
import type { OrderPatch } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  return guard("oms", async () => {
    const { id } = await params;
    const order = await getOrder(decodeURIComponent(id).replace(/^#/, ""));
    if (!order) return fail(`Order ${id} not found`, 404);
    return json({ order: (await withTypedCities([order]))[0], events: await listEvents(order.id) });
  });
}

/** Returns { order, events, warnings } */
export async function PATCH(req: Request, { params }: Ctx) {
  return guard("oms", async () => {
    const { id } = await params;
    let body: OrderPatch;
    try {
      body = (await req.json()) as OrderPatch;
    } catch {
      return fail("Invalid JSON body");
    }
    if (!body || typeof body !== "object") return fail("Invalid body");
    const editsMoreThanComment = Object.keys(body).some((k) => k !== "comment");
    const me = await requirePermission(req, editsMoreThanComment ? "orders.edit" : "orders.comment");
    if (isResponse(me)) return me;
    try {
      const { order, warnings } = await patchOrder(decodeURIComponent(id).replace(/^#/, ""), body);
      return json({ order, events: await listEvents(order.id), warnings });
    } catch (e) {
      if (e instanceof EditError) return fail(e.message, e.status);
      throw e;
    }
  });
}
