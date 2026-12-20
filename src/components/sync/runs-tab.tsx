import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SyncRunView } from "@/lib/sync/types";
import { SyncStatusBadge } from "./status-badge";
import { RunsChart } from "./runs-chart";
import { fmtDate, fmtDuration, fmtNum } from "./format";

export function RunsTab({ runs, loading, error }: { runs: SyncRunView[]; loading: boolean; error: string | null }) {
  if (error) return <p className="py-6 text-sm text-destructive">Could not load runs: {error}</p>;
  if (loading && runs.length === 0) return <div className="space-y-4"><RunsChart runs={runs} loading /><Skeleton className="h-40 w-full" /></div>;
  if (runs.length === 0) return <RunsChart runs={runs} loading={false} />;
  return (
    <div className="space-y-4">
    <RunsChart runs={runs} loading={false} />
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Started</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Trigger</TableHead>
            <TableHead className="text-right">Updated</TableHead>
            <TableHead className="text-right">Set to 0</TableHead>
            <TableHead className="text-right">Unchanged</TableHead>
            <TableHead className="text-right">Skipped</TableHead>
            <TableHead className="text-right">Errors</TableHead>
            <TableHead>Duration</TableHead>
            <TableHead className="min-w-64">Message</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {runs.map((r) => (
            <TableRow key={r.runId}>
              <TableCell className="whitespace-nowrap">{fmtDate(r.startedAt)}</TableCell>
              <TableCell><SyncStatusBadge status={r.status} /></TableCell>
              <TableCell className="capitalize">{r.trigger}</TableCell>
              <TableCell className="text-right tabular-nums">{fmtNum(r.updated)}</TableCell>
              <TableCell className="text-right tabular-nums">{fmtNum(r.setToZero)}</TableCell>
              <TableCell className="text-right tabular-nums">{fmtNum(r.unchanged)}</TableCell>
              <TableCell className="text-right tabular-nums">{fmtNum(r.skipped)}</TableCell>
              <TableCell className={`text-right tabular-nums ${r.errors ? "font-medium text-destructive" : ""}`}>{fmtNum(r.errors)}</TableCell>
              <TableCell className="whitespace-nowrap">{fmtDuration(r.startedAt, r.finishedAt)}</TableCell>
              <TableCell className="max-w-md whitespace-normal text-xs text-muted-foreground">{r.message ?? "–"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
    </div>
  );
}
