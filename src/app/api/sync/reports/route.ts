import { fail, guard, json } from "@/lib/api";
import { getTotalsReport, getUnmatchedReport } from "@/lib/sync";

export const dynamic = "force-dynamic";

/** GET /api/sync/reports?type=unmatched|totals */
export async function GET(req: Request) {
  return guard("sync", async () => {
    const type = new URL(req.url).searchParams.get("type");
    if (type === "unmatched") return json(await getUnmatchedReport());
    if (type === "totals") return json(await getTotalsReport());
    return fail("type must be 'unmatched' or 'totals'");
  });
}
