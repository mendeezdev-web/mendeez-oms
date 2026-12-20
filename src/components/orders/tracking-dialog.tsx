"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { COURIER_LABELS, type Order, type TrackingInfo } from "@/lib/types";
import { fetchTracking } from "./api";
import { errMsg } from "./format";
import { redirectOn401 } from "./handle-auth";
import { TrackingTimeline } from "./tracking-timeline";

type TrackingOrder = Pick<Order, "id" | "trackingNumber" | "courier">;

function TrackingBody({ order }: { order: TrackingOrder }) {
  const [info, setInfo] = useState<TrackingInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    fetchTracking(order.id).then(
      (t) => alive && setInfo(t),
      (e) => {
        if (!alive || redirectOn401(e)) return;
        setError(errMsg(e));
      },
    );
    return () => {
      alive = false;
    };
  }, [order.id, attempt]);

  function retry() {
    setError(null);
    setAttempt((n) => n + 1);
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Tracking · Order #{order.id}</DialogTitle>
        <DialogDescription>
          {order.courier ? COURIER_LABELS[order.courier] : "Courier"} ·{" "}
          <span className="font-mono">{order.trackingNumber}</span>
        </DialogDescription>
      </DialogHeader>
      {error && (
        <div className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
          <p className="text-destructive">{error}</p>
          <Button size="sm" variant="outline" onClick={retry}>
            <RefreshCw /> Retry
          </Button>
        </div>
      )}
      {!info && !error && (
        <div className="space-y-3">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      )}
      {info && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Badge>{info.statusText}</Badge>
            <span className="text-xs text-muted-foreground">{info.state.replace("_", " ")}</span>
          </div>
          <div className="max-h-96 overflow-y-auto pr-1">
            <TrackingTimeline events={info.events} />
          </div>
        </div>
      )}
    </>
  );
}

export function TrackingDialog({ order, onClose }: { order: TrackingOrder | null; onClose: () => void }) {
  return (
    <Dialog open={order !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">{order && <TrackingBody key={order.id} order={order} />}</DialogContent>
    </Dialog>
  );
}
