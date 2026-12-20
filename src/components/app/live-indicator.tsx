"use client";
import { cn } from "@/lib/utils";
import type { LiveState } from "@/hooks/use-live";

/** Small "Live" pill for page headers. */
export function LiveIndicator({ state }: { state: LiveState }) {
  const label = state === "live" ? "Live" : state === "connecting" ? "Connecting…" : "Offline";
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs text-muted-foreground" title={state === "live" ? "Updates appear instantly" : "Refreshing every minute"}>
      <span className={cn("size-1.5 rounded-full", state === "live" ? "animate-pulse bg-emerald-500 motion-reduce:animate-none" : state === "connecting" ? "bg-amber-500" : "bg-zinc-400")} />
      {label}
    </span>
  );
}
