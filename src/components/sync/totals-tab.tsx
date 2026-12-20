"use client";
import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/lib/fetcher";
import { ChartContainer } from "@/components/ui/chart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useReducedMotion } from "@/components/charts/use-reduced-motion";
import type { LocationTotal, TotalsReport } from "@/lib/sync/types";
import { redirectOn401 } from "@/components/orders/handle-auth";
import { errText, fmtDate, fmtNum } from "./format";
import { StatTile } from "./stat-tile";
import { ANIM_MS, AXIS_TICK, GRID_STROKE, VizCard, VizEmpty, VizSkeleton, VizTooltipBody, compact } from "./viz";

const ROW = 34;
const truncate = (s: string, n = 24) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const signed = (n: number) => `${n > 0 ? "+" : ""}${n.toLocaleString("en-US")}`;
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "0%");

function LocationsChart({ locations, reduced }: { locations: LocationTotal[]; reduced: boolean }) {
  const data = useMemo(() => [...locations].sort((a, b) => b.units - a.units), [locations]);
  const total = data.reduce((s, l) => s + l.units, 0);
  const height = Math.max(160, data.length * ROW + 40);
  const labelW = Math.min(170, Math.max(90, Math.max(...data.map((d) => truncate(d.name).length)) * 6.6));
  const top = data[0];
  const takeaway = top
    ? data.length === 1
      ? `${top.name} holds all ${fmtNum(total)} GTECH units.`
      : `${top.name} holds ${pct(top.units, total)} of the ${fmtNum(total)} GTECH units across ${data.length} locations.`
    : "";
  const table = (
    <Table>
      <TableHeader><TableRow><TableHead>GTECH location</TableHead><TableHead className="text-right">Units</TableHead><TableHead className="text-right">Share</TableHead><TableHead className="text-right">Barcodes</TableHead></TableRow></TableHeader>
      <TableBody>
        {data.map((l) => (
          <TableRow key={l.code}>
            <TableCell>{l.name} <span className="font-mono text-xs text-muted-foreground">{l.code}</span></TableCell>
            <TableCell className="text-right tabular-nums">{fmtNum(l.units)}</TableCell>
            <TableCell className="text-right tabular-nums">{pct(l.units, total)}</TableCell>
            <TableCell className="text-right tabular-nums">{fmtNum(l.barcodes)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
  return (
    <VizCard title="GTECH units by location" takeaway={takeaway} table={table} height={height} className="lg:col-span-3">
      <ChartContainer config={{}} className="aspect-auto w-full" style={{ height }}>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 56, bottom: 0, left: 0 }} barCategoryGap={10}>
          <CartesianGrid horizontal={false} stroke={GRID_STROKE} strokeWidth={1} />
          <XAxis type="number" tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={compact} allowDecimals={false} />
          <YAxis type="category" dataKey="name" width={labelW} tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={(v: string) => truncate(v)} />
          <Tooltip
            cursor={{ fill: GRID_STROKE, opacity: 0.4 }}
            content={({ active, payload }) => {
              const d = active ? (payload?.[0]?.payload as LocationTotal | undefined) : undefined;
              if (!d) return null;
              return <VizTooltipBody title={`${d.name} (${d.code})`} rows={[{ label: "GTECH units", value: d.units, color: "var(--chart-1)" }, { label: "Share of total", value: pct(d.units, total) }, { label: "Barcodes", value: d.barcodes }]} />;
            }}
          />
          <Bar dataKey="units" name="GTECH units" fill="var(--chart-1)" barSize={20} radius={[0, 4, 4, 0]} isAnimationActive={!reduced} animationDuration={ANIM_MS} animationEasing="ease-out">
            <LabelList dataKey="units" position="right" fill="var(--foreground)" fontSize={12} formatter={(v: unknown) => fmtNum(Number(v))} />
          </Bar>
        </BarChart>
      </ChartContainer>
    </VizCard>
  );
}

function CompareChart({ data, reduced }: { data: TotalsReport; reduced: boolean }) {
  const rows = [
    { name: "Shopify now", units: data.shopifyUnits },
    { name: "GTECH total", units: data.gtechUnits },
    { name: "Shopify after sync", units: data.targetUnits },
  ];
  const diff = data.difference;
  const gap = data.gtechUnits - data.targetUnits;
  const takeaway = `${diff === 0 ? "Shopify matches GTECH" : `Shopify shows ${fmtNum(Math.abs(diff))} ${diff > 0 ? "more" : "fewer"} units than GTECH holds`}; after the sync it shows ${fmtNum(data.targetUnits)} (${fmtNum(Math.max(gap, 0))} held back by the buffer or unmatched).`;
  const height = 3 * 44 + 40;
  const table = (
    <Table>
      <TableHeader><TableRow><TableHead>Measure</TableHead><TableHead className="text-right">Units</TableHead></TableRow></TableHeader>
      <TableBody>
        {rows.map((r) => <TableRow key={r.name}><TableCell>{r.name}</TableCell><TableCell className="text-right tabular-nums">{fmtNum(r.units)}</TableCell></TableRow>)}
        <TableRow><TableCell>Difference (Shopify − GTECH)</TableCell><TableCell className="text-right tabular-nums">{signed(diff)}</TableCell></TableRow>
      </TableBody>
    </Table>
  );
  return (
    <VizCard title="Shopify vs GTECH" takeaway={takeaway} table={table} height={height} className="lg:col-span-2">
      <ChartContainer config={{}} className="aspect-auto w-full" style={{ height }}>
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 56, bottom: 0, left: 0 }} barCategoryGap={14}>
          <CartesianGrid horizontal={false} stroke={GRID_STROKE} strokeWidth={1} />
          <XAxis type="number" tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={compact} allowDecimals={false} />
          <YAxis type="category" dataKey="name" width={118} tick={AXIS_TICK} tickLine={false} axisLine={false} />
          <Tooltip
            cursor={{ fill: GRID_STROKE, opacity: 0.4 }}
            content={({ active, payload }) => {
              const d = active ? (payload?.[0]?.payload as (typeof rows)[number] | undefined) : undefined;
              if (!d) return null;
              return <VizTooltipBody title={d.name} rows={[{ label: "Units", value: d.units, color: "var(--chart-1)" }, { label: "vs GTECH total", value: signed(d.units - data.gtechUnits) }]} />;
            }}
          />
          <Bar dataKey="units" name="Units" fill="var(--chart-1)" barSize={20} radius={[0, 4, 4, 0]} isAnimationActive={!reduced} animationDuration={ANIM_MS} animationEasing="ease-out">
            <LabelList dataKey="units" position="right" fill="var(--foreground)" fontSize={12} formatter={(v: unknown) => fmtNum(Number(v))} />
          </Bar>
        </BarChart>
      </ChartContainer>
    </VizCard>
  );
}

export function TotalsTab({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<TotalsReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    let alive = true;
    api<TotalsReport>("/api/sync/reports?type=totals")
      .then((d) => alive && (setData(d), setError(null)))
      .catch((e) => alive && !redirectOn401(e) && setError(errText(e)));
    return () => { alive = false; };
  }, [refreshKey]);

  if (error) return <p className="py-6 text-sm text-destructive">Could not load report: {error}</p>;
  if (!data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <div key={i} className="h-[86px] animate-pulse rounded-xl bg-muted" />)}</div>
        <div className="grid gap-4 lg:grid-cols-5">
          <VizSkeleton title="GTECH units by location" height={240} className="lg:col-span-3" />
          <VizSkeleton title="Shopify vs GTECH" height={172} className="lg:col-span-2" />
        </div>
      </div>
    );
  }
  if (!data.runId) return <p className="py-8 text-center text-sm text-muted-foreground">No totals yet – they are measured at the start of every sync run.</p>;
  const diff = data.difference;
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">Measured when the run started {fmtDate(data.at)} (before its changes were applied).</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Shopify units" value={data.shopifyUnits} hint="Available now" />
        <StatTile label="GTECH units (all active locations)" value={data.gtechUnits} hint="Before the buffer" />
        <StatTile label="Target after sync" value={data.targetUnits} hint="GTECH − buffer per variant" />
        <StatTile label="Difference (Shopify − GTECH)" value={diff} format={(n) => signed(Math.round(n))} hint={diff === 0 ? "In line" : diff > 0 ? "Shopify shows more than GTECH holds" : "Shopify shows less than GTECH holds"} />
      </div>
      <div className="grid gap-4 lg:grid-cols-5">
        {data.locations.length > 0 ? (
          <LocationsChart locations={data.locations} reduced={reduced} />
        ) : (
          <VizEmpty title="GTECH units by location" height={240} message="No per-location units were recorded for this run." className="lg:col-span-3" />
        )}
        <CompareChart data={data} reduced={reduced} />
      </div>
    </div>
  );
}
