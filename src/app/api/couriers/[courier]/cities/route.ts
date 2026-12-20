import { guard, json, fail } from "@/lib/api";
import { isCourierId, listCities } from "@/lib/couriers";

export async function GET(_req: Request, ctx: { params: Promise<{ courier: string }> }) {
  return guard("oms", async () => {
    const { courier } = await ctx.params;
    if (!isCourierId(courier)) return fail(`Unknown courier '${courier}'`, 404);
    const res = json(await listCities(courier));
    res.headers.set("Cache-Control", "private, max-age=300");
    return res;
  });
}
