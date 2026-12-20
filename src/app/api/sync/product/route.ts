import { fail, guard, json } from "@/lib/api";
import { checkProduct } from "@/lib/sync";

export const dynamic = "force-dynamic";

/** GET /api/sync/product?barcode=… -> GTECH stock per location + Shopify qty + target qty */
export async function GET(req: Request) {
  return guard("sync", async () => {
    const barcode = new URL(req.url).searchParams.get("barcode")?.trim();
    if (!barcode) return fail("barcode is required");
    return json(await checkProduct(barcode));
  });
}
