import { createHash, timingSafeEqual } from "node:crypto";
import { fail, guard, json } from "@/lib/api";
import { currentUser } from "@/lib/auth/guard";
import { env } from "@/lib/env";
import { liveActionsOn } from "@/lib/live-actions";
import { logEvent } from "@/lib/log";
import { setSetting } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** SHA-256 (hex) of the owner's code. Not set = nobody can turn the switch on from the app. */
const codeHash = () => env("LIVE_ACTIONS_CODE_SHA256")?.trim().toLowerCase();

export async function GET() {
  return guard("system", async () => json({ on: await liveActionsOn(), ownerCodeSet: !!codeHash() }));
}

/** {on: false} needs settings.edit (proxy). {on: true, code} additionally needs the owner's code. */
export async function PUT(req: Request) {
  return guard("system", async () => {
    const body = (await req.json().catch(() => null)) as { on?: unknown; code?: unknown } | null;
    if (typeof body?.on !== "boolean") return fail("on must be true or false", 400);
    const who = (await currentUser(req))?.username ?? "unknown";
    if (body.on) {
      const want = codeHash();
      const got = createHash("sha256").update(String(body.code ?? "")).digest("hex");
      if (!want || want.length !== got.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) {
        await logEvent("warn", "system", `Refused to turn live actions ON (user ${who})`);
        return fail("Only the owner can turn this on: wrong or missing owner code", 403);
      }
    }
    await setSetting("live_actions", { on: body.on, by: who, at: new Date().toISOString() });
    await logEvent("warn", "system", `Live actions turned ${body.on ? "ON" : "OFF"} by ${who}`);
    return json({ on: body.on, ownerCodeSet: !!codeHash() });
  });
}
