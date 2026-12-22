import type { NextRequest } from "next/server";
import { guard, json } from "@/lib/api";
import { getStore, type ListOpts } from "@/lib/store";

export const dynamic = "force-dynamic";

export interface LogRow {
  id: string;
  at: string;
  level: "info" | "warn" | "error";
  source: string;
  message: string;
  meta: Record<string, unknown> | null;
}

/** GET /api/logs?level=&source=&q=&limit=&offset= -> { logs: LogRow[], total: number } newest first (limit = page size) */
export async function GET(req: NextRequest) {
  return guard("system", async () => {
    const sp = req.nextUrl.searchParams;
    const level = sp.get("level")?.trim();
    const source = sp.get("source")?.trim();
    const q = sp.get("q")?.trim();
    const limit = Math.min(Math.max(Number(sp.get("limit")) || 200, 1), 1000);
    const offset = Math.max(Number(sp.get("offset")) || 0, 0);

    const opts: ListOpts = { order: { column: "at", ascending: false }, limit, offset };
    const eq: Record<string, string> = {};
    if (level && level !== "all") eq.level = level;
    if (source && source !== "all") eq.source = source;
    if (Object.keys(eq).length) opts.eq = eq;
    if (q) opts.search = { columns: ["message", "source"], text: q };

    const [logs, total] = await Promise.all([getStore().list<LogRow>("system_logs", opts), getStore().count("system_logs", { eq: opts.eq, search: opts.search })]);
    return json({ logs, total });
  });
}
