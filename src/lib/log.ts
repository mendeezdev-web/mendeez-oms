/** Persistent error/info log visible on the Logs page. Never throws. */
import { getStore } from "./store";

export type LogSource = "shopify" | "gtech" | "postex" | "mnp" | "oms" | "sync" | "webhook" | "system";
export async function logEvent(level: "info" | "warn" | "error", source: LogSource, message: string, meta?: Record<string, unknown>) {
  try {
    await getStore().insert("system_logs", {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      level,
      source,
      message: message.slice(0, 2000),
      meta: meta ?? null,
    });
  } catch (e) {
    console.error("[log] failed to persist log", e, message);
  }
  if (level === "error") console.error(`[${source}] ${message}`);
}
