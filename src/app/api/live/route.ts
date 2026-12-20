import { createClient } from "@supabase/supabase-js";
import { fail } from "@/lib/api";
import { isResponse, requirePermission } from "@/lib/auth/guard";
import { can } from "@/lib/auth/permissions";
import { env, isMock } from "@/lib/env";
import { LIVE_PERMISSION, LIVE_TABLES, onChange, type LiveEvent, type LiveTable } from "@/lib/live";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;
const STREAM_MS = 270_000; // end before the platform limit; EventSource reconnects automatically and pages refetch on reconnect

/** GET /api/live?tables=orders,sync_runs — Server-Sent Events: one `data: {table,op,id}` line per change. */
export async function GET(req: Request) {
  const me = await requirePermission(req, null);
  if (isResponse(me)) return me;
  const asked = (new URL(req.url).searchParams.get("tables") ?? LIVE_TABLES.join(",")).split(",") as LiveTable[];
  const tables = asked.filter((t) => (LIVE_TABLES as readonly string[]).includes(t) && can(me.role, LIVE_PERMISSION[t]));
  if (!tables.length) return fail("Nothing to subscribe to for your role", 403);

  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (s: string) => {
        try {
          controller.enqueue(enc.encode(s));
        } catch {
          cleanup();
        }
      };
      const push = (e: LiveEvent) => tables.includes(e.table) && send(`data: ${JSON.stringify(e)}\n\n`);
      send("retry: 3000\n\n: connected\n\n");

      const offLocal = onChange(push);
      const ping = setInterval(() => send(": ping\n\n"), 20_000);
      const stop = setTimeout(() => cleanup(), STREAM_MS);

      // Cross-instance changes straight from the database (Supabase Realtime, server-side, service role).
      let channelCleanup = () => {};
      if (!isMock("supabase")) {
        const sb = createClient(env("SUPABASE_URL")!, env("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
        let ch = sb.channel(`live-${crypto.randomUUID()}`);
        for (const t of tables) {
          ch = ch.on("postgres_changes", { event: "*", schema: "public", table: t }, (p) => {
            const row = (p.new && Object.keys(p.new).length ? p.new : p.old) as { id?: string } | undefined;
            push({ table: t, op: p.eventType.toLowerCase(), id: row?.id });
          });
        }
        ch.subscribe();
        channelCleanup = () => void sb.removeChannel(ch);
      }

      let closed = false;
      cleanup = () => {
        if (closed) return;
        closed = true;
        offLocal();
        clearInterval(ping);
        clearTimeout(stop);
        channelCleanup();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      req.signal.addEventListener("abort", cleanup);
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" } });
}
