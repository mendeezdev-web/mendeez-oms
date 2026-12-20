"use client";

import Link from "next/link";
import { useCan } from "@/components/orders/handle-auth";
import { ArrowRight, CheckCircle2, CircleDashed, Loader2, OctagonAlert, Eye, TriangleAlert, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardData, DashboardSync } from "@/lib/dashboard/types";
import { fmtInt, timeAgo } from "./format";
import { StatusPill, statusInk, statusWash, type Severity } from "./status";

const STATUS: Record<DashboardSync["status"], { label: string; severity: Severity | null; Icon: LucideIcon }> = {
  completed: { label: "Completed", severity: "good", Icon: CheckCircle2 },
  partial: { label: "Completed with errors", severity: "warning", Icon: TriangleAlert },
  failed: { label: "Failed", severity: "critical", Icon: OctagonAlert },
  running: { label: "Running", severity: null, Icon: Loader2 },
  dry_run: { label: "Preview only", severity: null, Icon: Eye },
};

function Stat({ label, value, danger }: { label: string; value: number; danger?: boolean }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="flex items-center gap-1.5 text-xl font-semibold">
        {fmtInt(value)}
        {danger && value > 0 && <TriangleAlert className="size-4" style={{ color: statusInk("serious") }} aria-label="Has errors" />}
      </div>
    </div>
  );
}

export function SyncCard({ data, className }: { data: DashboardData; className?: string }) {
  const can = useCan();
  const run = data.lastSync;
  const meta = run ? STATUS[run.status] : null;
  return (
    <Card className={className}>
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div>
          <CardTitle className="text-base">Inventory sync</CardTitle>
          <CardDescription>
            {run ? `Last run ${timeAgo(run.finishedAt ?? run.startedAt)} · ${run.trigger === "cron" ? "scheduled" : run.trigger === "manual" ? "manual" : "preview"}` : "GTECH stock to Shopify"}
          </CardDescription>
        </div>
        {can("inventory.view") && (
          <Button variant="outline" size="sm" render={<Link href="/inventory-sync" />}>
            Open Inventory Sync <ArrowRight data-icon="inline-end" />
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {!run || !meta ? (
          <div className="flex items-center gap-3 rounded-lg bg-muted/50 px-4 py-6 text-sm text-muted-foreground">
            <CircleDashed className="size-5 shrink-0" aria-hidden />
            <span>No sync has run yet. Start one from the Inventory Sync page, or wait for the scheduled run.</span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
            <div className="space-y-1">
              <div className="text-xs text-muted-foreground">Status</div>
              {meta.severity ? (
                <StatusPill severity={meta.severity} label={meta.label} />
              ) : (
                <span className="inline-flex h-5 items-center gap-1 rounded-full bg-muted px-2 text-xs font-medium">
                  <meta.Icon className={run.status === "running" ? "size-3 animate-spin" : "size-3"} aria-hidden />
                  {meta.label}
                </span>
              )}
            </div>
            <Stat label="Updated" value={run.updated} />
            <Stat label="Set to 0" value={run.setToZero} />
            <Stat label="Skipped" value={run.skipped} />
            <Stat label="Errors" value={run.errors} danger />
          </div>
        )}
        {run?.message && (
          <p className="mt-3 line-clamp-2 text-xs text-muted-foreground" style={{ borderLeft: `2px solid ${statusWash("warning")}`, paddingLeft: 8 }}>
            {run.message}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
