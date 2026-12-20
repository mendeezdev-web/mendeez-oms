import { fail, guard, json } from "@/lib/api";
import { getTracking, TrackingError } from "@/lib/oms/tracking";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return guard("oms", async () => {
    const { id } = await params;
    try {
      return json(await getTracking(decodeURIComponent(id).replace(/^#/, "")));
    } catch (e) {
      if (e instanceof TrackingError) return fail(e.message, e.status);
      throw e;
    }
  });
}
