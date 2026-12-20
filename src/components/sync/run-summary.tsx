import { AlertTriangle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatTile } from "./stat-tile";
import type { SyncRunView } from "@/lib/sync/types";
import { SyncStatusBadge } from "./status-badge";
import { fmtDate, fmtDuration } from "./format";

export function FailedLocationBanner({ run }: { run: SyncRunView | null }) {
  if (!run || run.status !== "failed" || !run.failedLocations?.length) return null;
  return (
    <div role="alert" className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <div className="space-y-1">
        <p className="font-medium">
          The last sync was stopped: {run.failedLocations.length === 1 ? "a GTECH location" : "GTECH locations"} failed to load ({run.failedLocations.join(", ")}).
        </p>
        <p className="text-destructive/80">No Shopify quantities were changed. A failed location is never treated as zero stock. Fix the issue (see Logs) and run the sync again.</p>
      </div>
    </div>
  );
}

export function RunSummary({ run, loading }: { run: SyncRunView | null; loading: boolean }) {
  if (loading && !run) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-20 w-full" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-16" />)}</div>
      </div>
    );
  }
  if (!run) {
    return (
      <Card size="sm">
        <CardContent className="py-6 text-center text-sm text-muted-foreground">No sync has run yet. Use “Preview changes” to see what would happen, or “Run sync now”.</CardContent>
      </Card>
    );
  }
  return (
    <div className="space-y-3">
      <Card size="sm">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            Last run <SyncStatusBadge status={run.status} />
            <span className="text-xs font-normal text-muted-foreground">({run.trigger})</span>
          </CardTitle>
          <CardDescription>
            Started {fmtDate(run.startedAt)} · Finished {fmtDate(run.finishedAt)} · Duration {fmtDuration(run.startedAt, run.finishedAt)}
          </CardDescription>
        </CardHeader>
        {run.message && <CardContent className="text-sm">{run.message}</CardContent>}
      </Card>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatTile label="Updated" value={run.updated} />
        <StatTile label="Set to 0" value={run.setToZero} />
        <StatTile label="Unchanged" value={run.unchanged} />
        <StatTile label="Skipped (no Shopify match)" value={run.skipped} />
        <StatTile label="Errors" value={run.errors} tone="bad" icon={run.errors > 0 ? <AlertTriangle aria-hidden className="size-3.5 text-destructive" /> : undefined} />
      </div>
    </div>
  );
}
