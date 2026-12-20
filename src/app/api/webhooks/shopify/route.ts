import { fail, guard, json } from "@/lib/api";
import { logEvent } from "@/lib/log";
import { ingestWebhookBody } from "@/lib/oms/intake";
import { shopify } from "@/lib/shopify";

/** Shopify orders/create webhook. Signature is verified against the RAW body. */
export async function POST(req: Request) {
  return guard("webhook", async () => {
    const raw = await req.text();
    const hmac = req.headers.get("x-shopify-hmac-sha256");
    if (!shopify.verifyWebhook(raw, hmac)) {
      await logEvent("warn", "webhook", "Shopify webhook rejected: invalid signature", { topic: req.headers.get("x-shopify-topic") });
      return fail("Invalid signature", 401);
    }
    const result = await ingestWebhookBody(raw);
    return json({ ok: true, ...result });
  });
}
