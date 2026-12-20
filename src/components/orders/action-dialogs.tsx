"use client";

import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { FailureReport } from "./use-order-actions";

export function CancelConfirmDialog({
  ids,
  onConfirm,
  onDismiss,
}: {
  ids: string[] | null;
  onConfirm: () => void;
  onDismiss: () => void;
}) {
  const n = ids?.length ?? 0;
  return (
    <Dialog open={ids !== null} onOpenChange={(o) => !o && onDismiss()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Cancel {n} order{n === 1 ? "" : "s"}?
          </DialogTitle>
          <DialogDescription>
            This cancels the order{n === 1 ? "" : "s"}, any courier booking and the matching GTECH order. It cannot be
            undone.
          </DialogDescription>
        </DialogHeader>
        {ids && (
          <p className="max-h-24 overflow-y-auto rounded-md bg-muted px-2.5 py-2 text-xs text-muted-foreground">
            {ids.map((i) => `#${i}`).join(", ")}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onDismiss}>
            Keep orders
          </Button>
          <Button variant="destructive" onClick={onConfirm}>
            Cancel {n === 1 ? "order" : `${n} orders`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function FailureReportDialog({ report, onClose, onRetryBooking }: { report: FailureReport | null; onClose: () => void; onRetryBooking?: (r: NonNullable<FailureReport["retryBooking"]>) => void }) {
  return (
    <Dialog open={report !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        {report && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <AlertTriangle className="size-4 text-destructive" />
                {report.title}: {report.failures.length} failed
              </DialogTitle>
              <DialogDescription className="flex items-center gap-1.5">
                {report.succeeded > 0 && <CheckCircle2 className="size-3.5 text-emerald-600" />}
                {report.succeeded} succeeded. Fix the issues below and try the failed orders again.
              </DialogDescription>
            </DialogHeader>
            <ul className="max-h-80 space-y-2 overflow-y-auto">
              {report.failures.map((f) => (
                <li key={f.id} className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2">
                  <div className="text-sm font-medium">Order #{f.id}</div>
                  <p className="mt-0.5 text-sm break-words text-destructive">{f.message || "Unknown error"}</p>
                </li>
              ))}
            </ul>
            <DialogFooter>
              {report.retryBooking && onRetryBooking && (
                <Button
                  variant="destructive"
                  onClick={() => {
                    onClose();
                    onRetryBooking(report.retryBooking!);
                  }}
                >
                  Book anyway ({report.retryBooking.ids.length})
                </Button>
              )}
              <Button variant={report.retryBooking ? "outline" : "default"} onClick={onClose}>Close</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
