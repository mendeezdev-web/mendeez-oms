import type { NextRequest } from "next/server";
import { fail, guard, json } from "@/lib/api";
import { ECOMMERCE_LOCATION_CODE } from "@/lib/config";
import { getLocations, setLocations } from "@/lib/settings";
import { validateLocations } from "./validate";

export const dynamic = "force-dynamic";

export async function GET() {
  return guard("system", async () => json({ locations: await getLocations(), ecommerceCode: ECOMMERCE_LOCATION_CODE }));
}

export async function PUT(req: NextRequest) {
  return guard("system", async () => {
    const body = await req.json().catch(() => null);
    const res = validateLocations(body?.locations);
    if (typeof res === "string") return fail(res, 400);
    await setLocations(res);
    return json({ locations: res });
  });
}
