import { guard, json } from "@/lib/api";
import { listCities } from "@/lib/couriers";

/** Canonical dropdown list = PostEx operational cities. */
export async function GET() {
  return guard("oms", async () => {
    const res = json({ cities: await listCities("postex") });
    res.headers.set("Cache-Control", "private, max-age=300");
    return res;
  });
}
