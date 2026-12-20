import type { NextRequest } from "next/server";
import { fail, guard, json } from "@/lib/api";
import { DEFAULT_POLICY, type Policy } from "@/lib/config";
import { getPolicy, setPolicy } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  return guard("system", async () => json({ policy: await getPolicy(), defaults: DEFAULT_POLICY }));
}

export async function PUT(req: NextRequest) {
  return guard("system", async () => {
    const body = (await req.json().catch(() => null))?.policy as Partial<Policy> | undefined;
    if (!body || typeof body !== "object") return fail("policy object required", 400);
    if (typeof body.approvalPerOrder !== "boolean") return fail("approvalPerOrder must be true or false", 400);
    if (body.stockCheckScope !== "all" && body.stockCheckScope !== "ecommerce") return fail("stockCheckScope must be 'all' or 'ecommerce'", 400);
    if (body.gtechCompleteAt !== "dispatch" && body.gtechCompleteAt !== "delivery") return fail("gtechCompleteAt must be 'dispatch' or 'delivery'", 400);
    const policy: Policy = {
      approvalPerOrder: body.approvalPerOrder,
      stockCheckScope: body.stockCheckScope,
      gtechCompleteAt: body.gtechCompleteAt,
    };
    await setPolicy(policy);
    return json({ policy });
  });
}
