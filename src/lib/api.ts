/** Route-handler helpers (server) */
import { NextResponse } from "next/server";
import { logEvent, type LogSource } from "./log";

export function json<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}
export function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}
/** Wrap a handler: logs and returns {error} on exception. */
export async function guard(source: LogSource, fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await logEvent("error", source, msg);
    return fail(msg, 500);
  }
}
