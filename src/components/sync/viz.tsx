"use client";
import { useState } from "react";
import { BarChart3, Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ChartCard } from "@/components/charts/chart-card";
import { cn } from "@/lib/utils";

/** Shared look for every chart on the sync page (tokens only; correct in light and dark). */
export const AXIS_TICK = { fill: "var(--viz-text)", fontSize: 12 } as const;
export const GRID_STROKE = "var(--viz-grid)";
export const SURFACE = "var(--viz-surface)";
export const ANIM_MS = 700;
export const ENTER = "animate-in fade-in-0 slide-in-from-bottom-2 duration-500 motion-reduce:animate-none";

/** Chart card with a computed one-line takeaway and a "View as table" twin. `height` keeps chart/skeleton/empty state the same size. */
export function VizCard({
  title, takeaway, table, children, height, className,
}: { title: string; takeaway: string; table: React.ReactNode; children: React.ReactNode; height: number; className?: string }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <ChartCard
      title={title}
      description={takeaway}
      className={cn(ENTER, className)}
      action={
        <Button variant="ghost" size="sm" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)} className="shrink-0 text-muted-foreground">
          {asTable ? <BarChart3 /> : <Table2 />} {asTable ? "View as chart" : "View as table"}
        </Button>
      }
    >
      {asTable ? (
        <div className="max-h-[360px] overflow-auto rounded-lg border" style={{ minHeight: Math.min(height, 120) }}>{table}</div>
      ) : (
        <div style={{ minHeight: height }}>{children}</div>
      )}
    </ChartCard>
  );
}

/** Same-size placeholder while a chart loads (no layout shift). */
export function VizSkeleton({ title, height, className }: { title: string; height: number; className?: string }) {
  return (
    <ChartCard title={title} description="Loading…" className={className}>
      <Skeleton style={{ height }} className="w-full" />
    </ChartCard>
  );
}

/** Same-size empty state. */
export function VizEmpty({ title, height, message, className }: { title: string; height: number; message: string; className?: string }) {
  return (
    <ChartCard title={title} description="Nothing to plot yet" className={className}>
      <div style={{ height }} className="flex items-center justify-center rounded-lg border border-dashed px-4 text-center text-sm text-muted-foreground">{message}</div>
    </ChartCard>
  );
}

export interface LegendItem { label: string; color: string; icon?: React.ReactNode }
/** Legend (≥2 series). Swatch is the mark; the text stays in a text token. */
export function VizLegend({ items, className }: { items: LegendItem[]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground", className)}>
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span aria-hidden className="inline-block size-2.5 rounded-[3px]" style={{ background: i.color }} />
          {i.icon}
          {i.label}
        </li>
      ))}
    </ul>
  );
}

export interface TipRow { label: string; value: number | string; color?: string }
/** Recharts tooltip body: values lead, names secondary, line keys not boxes. */
export function VizTooltipBody({ title, rows }: { title?: string; rows: TipRow[] }) {
  return (
    <div className="min-w-40 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
      {title && <div className="mb-1.5 font-medium">{title}</div>}
      <div className="grid gap-1">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-2 text-muted-foreground">
              {r.color ? <span aria-hidden className="h-0.5 w-3 rounded-full" style={{ background: r.color }} /> : <span aria-hidden className="w-3" />}
              {r.label}
            </span>
            <span className="font-semibold tabular-nums text-foreground">{typeof r.value === "number" ? r.value.toLocaleString("en-US") : r.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export const compact = (n: number) => Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);
