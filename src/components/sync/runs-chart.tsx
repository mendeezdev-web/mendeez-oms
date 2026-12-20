"use client";
import { useMemo } from "react";
import { AlertTriangle } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { ChartContainer } from "@/components/ui/chart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useReducedMotion } from "@/components/charts/use-reduced-motion";
import type { SyncRunView } from "@/lib/sync/types";
import { SyncStatusBadge } from "./status-badge";
import { fmtNum } from "./format";
import { ANIM_MS, AXIS_TICK, GRID_STROKE, SURFACE, VizCard, VizEmpty, VizLegend, VizSkeleton, VizTooltipBody, compact } from "./viz";

const HEIGHT = 300;
const MAX_RUNS = 20;
type Key = "updated" | "setToZero" | "skipped" | "errors";
// Fixed categorical order; errors are state, so they take the status token.
const SERIES: { key: Key; label: string; color: string }[] = [
  { key: "updated", label: "Updated", color: "var(--chart-1)" },
  { key: "setToZero", label: "Set to 0", color: "var(--chart-2)" },
  { key: "skipped", label: "Skipped (unmatched)", color: "var(--chart-3)" },
  { key: "errors", label: "Errors", color: "var(--status-critical)" },
];

interface Datum { runId: string; at: number; label: string; status: SyncRunView["status"]; trigger: string; updated: number; setToZero: number; skipped: number; errors: number; unchanged: number }

const fmtTick = (ms: number) => new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Stacked segment: 2px surface gap via a surface stroke, 4px rounded only at the data end (the top-most non-empty segment), square at the baseline. */
function makeShape(index: number) {
  const later = SERIES.slice(index + 1).map((s) => s.key);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return function Segment(p: any) {
    const { x, y, width, height, fill, payload } = p as { x: number; y: number; width: number; height: number; fill: string; payload: Datum };
    if (!(height > 0) || !(width > 0)) return <g />;
    const isTop = later.every((k) => !(payload[k] > 0));
    const r = isTop ? Math.min(4, width / 2, height) : 0;
    const d = `M${x},${y + height} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + width - r},${y} Q${x + width},${y} ${x + width},${y + r} L${x + width},${y + height} Z`;
    return <path d={d} fill={fill} stroke={SURFACE} strokeWidth={2} paintOrder="stroke" />;
  };
}
const SHAPES = SERIES.map((_, i) => makeShape(i));

export function RunsChart({ runs, loading }: { runs: SyncRunView[]; loading: boolean }) {
  const reduced = useReducedMotion();
  const data: Datum[] = useMemo(
    () =>
      runs
        .filter((r) => r.status !== "dry_run")
        .slice(0, MAX_RUNS)
        .reverse()
        .map((r) => ({
          runId: r.runId, at: Date.parse(r.startedAt), label: fmtTick(Date.parse(r.startedAt)), status: r.status, trigger: r.trigger,
          updated: r.updated, setToZero: r.setToZero, skipped: r.skipped, errors: r.errors, unchanged: r.unchanged,
        })),
    [runs],
  );
  const title = `Changes per run (last ${MAX_RUNS})`;
  if (loading && data.length === 0) return <VizSkeleton title={title} height={HEIGHT} />;
  if (data.length === 0) return <VizEmpty title={title} height={HEIGHT} message="Runs will be charted here once the first sync has run." />;

  const last = data[data.length - 1];
  const errRuns = data.filter((d) => d.errors > 0).length;
  const takeaway = `Latest run: ${fmtNum(last.updated)} updated, ${fmtNum(last.setToZero)} set to 0, ${fmtNum(last.errors)} error${last.errors === 1 ? "" : "s"}. ${errRuns === 0 ? `No errors in the last ${data.length} run${data.length === 1 ? "" : "s"}.` : `Errors in ${errRuns} of the last ${data.length} runs.`}`;

  const table = (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Started</TableHead><TableHead>Status</TableHead>
          {SERIES.map((s) => <TableHead key={s.key} className="text-right">{s.label}</TableHead>)}
          <TableHead className="text-right">Unchanged</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {[...data].reverse().map((d) => (
          <TableRow key={d.runId}>
            <TableCell className="whitespace-nowrap">{d.label}</TableCell>
            <TableCell><SyncStatusBadge status={d.status} /></TableCell>
            {SERIES.map((s) => <TableCell key={s.key} className="text-right tabular-nums">{fmtNum(d[s.key])}</TableCell>)}
            <TableCell className="text-right tabular-nums">{fmtNum(d.unchanged)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  return (
    <VizCard title={title} takeaway={takeaway} table={table} height={HEIGHT}>
      <VizLegend items={SERIES.map((s) => ({ label: s.label, color: s.color, icon: s.key === "errors" ? <AlertTriangle aria-hidden className="size-3" /> : undefined }))} className="mb-2" />
      <ChartContainer config={{}} className="aspect-auto w-full" style={{ height: HEIGHT - 28 }}>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="20%">
          <CartesianGrid vertical={false} stroke={GRID_STROKE} strokeWidth={1} />
          <XAxis dataKey="at" type="category" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: GRID_STROKE }} tickFormatter={(v: number) => fmtTick(v)} minTickGap={32} interval="preserveStartEnd" />
          <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} allowDecimals={false} tickFormatter={compact} />
          <Tooltip
            cursor={{ fill: GRID_STROKE, opacity: 0.4 }}
            content={({ active, payload }) => {
              const d = active ? (payload?.[0]?.payload as Datum | undefined) : undefined;
              if (!d) return null;
              return (
                <VizTooltipBody
                  title={`${d.label} · ${d.trigger}`}
                  rows={[...SERIES.map((s) => ({ label: s.label, value: d[s.key], color: s.color })), { label: "Unchanged", value: d.unchanged }]}
                />
              );
            }}
          />
          {SERIES.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} stackId="runs" fill={s.color} maxBarSize={24} shape={SHAPES[i]} isAnimationActive={!reduced} animationDuration={ANIM_MS} animationEasing="ease-out" />
          ))}
        </BarChart>
      </ChartContainer>
    </VizCard>
  );
}
