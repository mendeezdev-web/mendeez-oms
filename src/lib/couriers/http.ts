/** Shared fetch wrapper for courier calls (fetch + AbortController only). */
import { logEvent, type LogSource } from "../log";

export interface CourierFetchOpts {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  headers?: Record<string, string>;
  body?: unknown;
  /** Retry on network error / 5xx. Only set for idempotent, read-only calls (GET track, city list). */
  retry?: boolean;
  timeoutMs?: number;
  /** Human label for error messages, e.g. "PostEx create order". */
  label: string;
  /** For calls that create something (booking): a timeout, network error or 5xx means it MAY have been created. */
  creates?: boolean;
}

/** The courier did not give a clear answer to a create call, so the booking may exist. Message starts with "UNCERTAIN:". */
export class CourierUncertainError extends Error {
  constructor(label: string, reason: string) {
    super(`UNCERTAIN: ${label} got no clear answer (${reason}). The booking may already exist; check the courier portal for this order before booking again.`);
  }
}

/** Pull a human message out of a courier JSON/text response. */
export function extractMessage(data: unknown): string {
  if (data == null) return "";
  if (typeof data === "string") return data.slice(0, 300);
  if (Array.isArray(data)) return data.length ? extractMessage(data[0]) : "";
  if (typeof data === "object") {
    const o = data as Record<string, unknown>;
    for (const k of ["statusMessage", "message", "Message", "error", "errorMessage", "description", "msg"]) {
      if (typeof o[k] === "string" && o[k]) return o[k] as string;
    }
  }
  return "";
}

/**
 * Returns parsed JSON (or text if not JSON). Throws Error("<label> failed (HTTP 400): <courier message>").
 * Never logs request bodies/headers (they contain credentials).
 */
export async function courierFetch<T = any>(source: LogSource, url: string, o: CourierFetchOpts): Promise<T> {
  const attempts = o.retry ? 3 : 1;
  let lastErr: Error | null = null;
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, 400 * i));
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 20000);
    try {
      const res = await fetch(url, {
        method: o.method ?? (o.body !== undefined ? "POST" : "GET"),
        headers: { Accept: "application/json", ...(o.body !== undefined ? { "Content-Type": "application/json" } : {}), ...o.headers },
        body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
        signal: ctrl.signal,
      });
      const text = await res.text();
      let data: any = text;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        /* keep text */
      }
      if (!res.ok) {
        const msg = extractMessage(data) || (typeof data === "string" ? data.slice(0, 200) : "") || res.statusText;
        const err = new Error(`${o.label} failed (HTTP ${res.status}): ${msg}`);
        if (res.status >= 500 && i < attempts - 1) {
          lastErr = err;
          continue;
        }
        await logEvent("error", source, err.message);
        throw o.creates && res.status >= 500 ? new CourierUncertainError(o.label, `HTTP ${res.status}`) : err;
      }
      return data as T;
    } catch (e) {
      if (e instanceof CourierUncertainError) throw e;
      const aborted = e instanceof Error && e.name === "AbortError";
      const err =
        e instanceof Error && e.message.startsWith(o.label)
          ? e
          : new Error(`${o.label} failed: ${aborted ? "request timed out" : "network error – " + (e instanceof Error ? e.message : String(e))}`);
      if (err === e) throw err; // already logged HTTP error (or an uncertain error thrown above)
      lastErr = err;
      if (i < attempts - 1) continue;
      await logEvent("error", source, err.message);
      throw o.creates ? new CourierUncertainError(o.label, aborted ? "request timed out" : "network error") : err;
    } finally {
      clearTimeout(timer);
    }
  }
  const err = lastErr ?? new Error(`${o.label} failed`);
  await logEvent("error", source, err.message);
  throw err;
}

/** Fallback text → normalised state classifier used by both couriers. */
export function classifyStatusText(text: string): import("../types").TrackingInfo["state"] {
  const t = text.toLowerCase();
  if (/cancel/.test(t)) return "cancelled";
  if (/return|rto|refused|undeliver/.test(t)) return "returned";
  if (/deliver/.test(t) && !/out for|attempt|under review|pending|undeliver/.test(t)) return "delivered";
  if (/transit|route|dispatch|out for|arriv|hub|warehouse|origin|destination|attempt|picked|pick up|received|under review|on the way/.test(t)) {
    // "At Merchant's Warehouse" / "booked" count as booked, handled by callers via code first
    if (/merchant|awaiting|not picked|booked|unpicked/.test(t)) return "booked";
    return "in_transit";
  }
  if (/book|created|generated|placed|pending|unbooked|merchant/.test(t)) return "booked";
  return "unknown";
}
