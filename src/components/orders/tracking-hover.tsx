"use client";

import { useRef, useState } from "react";
import { Loader2, Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { STAGE_STYLES } from "@/lib/stage-colors";
import { COURIER_LABELS, type Order, type TrackingInfo } from "@/lib/types";
import { cn } from "@/lib/utils";
import { fetchTracking } from "./api";
import { errMsg } from "./format";
import { redirectOn401 } from "./handle-auth";
import { TrackingTimeline } from "./tracking-timeline";

const STALE_MS = 60_000;

/** Tracking cell for Pending Shipment: live status, lazy hover preview (last 3 events), click = full history. */
export function TrackingHover({ order, onOpen }: { order: Order; onOpen: (o: Order) => void }) {
  const [info, setInfo] = useState<TrackingInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fetchedAt = useRef(0);

  async function load() {
    if (loading || Date.now() - fetchedAt.current < STALE_MS) return;
    setLoading(true);
    setError(null);
    try {
      setInfo(await fetchTracking(order.id));
      fetchedAt.current = Date.now();
    } catch (e) {
      if (!redirectOn401(e)) setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }

  const status = info?.statusText || order.courierStatus;
  return (
    <HoverCard onOpenChange={(open) => open && void load()}>
      <HoverCardTrigger
        delay={200}
        render={
          <button
            type="button"
            onClick={() => onOpen(order)}
            className="group flex flex-col items-start gap-0.5 rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        }
      >
        <span className="text-xs text-muted-foreground">
          {order.courier ? COURIER_LABELS[order.courier] : "Courier"}
        </span>
        <span className="font-mono text-xs underline-offset-2 group-hover:underline">{order.trackingNumber}</span>
        <Badge variant="secondary" className={cn("max-w-40 truncate", STAGE_STYLES.pending_shipment.badge)}>
          <Truck /> {status || "Awaiting status"}
        </Badge>
      </HoverCardTrigger>
      <HoverCardContent align="start" className={cn("w-72")}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="font-mono text-xs">{order.trackingNumber}</span>
          {info && <Badge variant="outline">{info.statusText}</Badge>}
        </div>
        {loading && !info && (
          <div className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Fetching live status…
          </div>
        )}
        {error && !info && <p className="text-sm text-destructive">{error}</p>}
        {info && <TrackingTimeline events={info.events} limit={3} />}
        <div className="mt-2 text-xs text-muted-foreground">Click for full history</div>
      </HoverCardContent>
    </HoverCard>
  );
}
