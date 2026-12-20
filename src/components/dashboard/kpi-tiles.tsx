"use client";

import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ChartContainer } from "@/components/ui/chart";
import { CountUp } from "@/components/charts/count-up";
import { useReducedMotion } from "@/components/charts/use-reduced-motion";
import type { DashboardData } from "@/lib/dashboard/types";
import { cn } from "@/lib/utils";
import { useCan } from "@/components/orders/handle-auth";
import { attentionItems, permissionForHref } from "./attention-items";
import { fmtDay, fmtInt, fmtRs } from "./format";
import { Reveal } from "./reveal";
import { SEVERITY, StatusPill, statusInk, type Severity } from "./status";

interface SparkPoint {
  date: string;
  v: number;
}

function Sparkline({ data, format, label }: { data: SparkPoint[]; format: (n: number) => string; label: string }) {
  const reduced = useReducedMotion();
  const last = data.length - 1;
  return (
    <ChartContainer config={{ v: { label, color: "var(--chart-1)" } }} className="aspect-auto h-10 w-full" aria-label={`${label}, last ${data.length} days`}>
      <LineChart data={data} margin={{ top: 6, right: 6, bottom: 4, left: 6 }}>
        <XAxis dataKey="date" hide />
        <YAxis hide domain={[0, "dataMax"]} />
        <Tooltip
          cursor={{ stroke: "var(--viz-axis)", strokeWidth: 1 }}
          isAnimationActive={false}
          allowEscapeViewBox={{ x: false, y: true }}
          content={({ active, payload }) => {
            const p = active ? (payload?.[0]?.payload as SparkPoint | undefined) : undefined;
            if (!p) return null;
            return (
              <div className="rounded-md border bg-popover px-2 py-1 text-xs shadow-md">
                <div className="font-semibold text-foreground">{format(p.v)}</div>
                <div className="text-muted-foreground">{fmtDay(p.date)}</div>
              </div>
            );
          }}
        />
        <Line
          type="monotone"
          dataKey="v"
          stroke="var(--chart-1)"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          dot={(p: { cx?: number; cy?: number; index?: number }) =>
            p.index === last && p.cx !== undefined && p.cy !== undefined ? (
              <circle key="end" cx={p.cx} cy={p.cy} r={4} fill="var(--chart-1)" stroke="var(--viz-surface)" strokeWidth={2} />
            ) : (
              <g key={p.index} />
            )
          }
          activeDot={{ r: 4, fill: "var(--chart-1)", stroke: "var(--viz-surface)", strokeWidth: 2 }}
          isAnimationActive={!reduced}
          animationDuration={800}
          animationEasing="ease-out"
        />
      </LineChart>
    </ChartContainer>
  );
}

/** Signed % change vs the previous period. Up is good for orders and revenue. */
function Delta({ now, before, label }: { now: number; before: number; label: string }) {
  if (before <= 0) return <span className="text-muted-foreground">No earlier data to compare</span>;
  const pct = Math.round(((now - before) / before) * 100);
  const dir: Severity | null = pct > 0 ? "good" : pct < 0 ? "critical" : null;
  const Icon = pct > 0 ? ArrowUpRight : pct < 0 ? ArrowDownRight : Minus;
  return (
    <span className="inline-flex items-center gap-1 text-muted-foreground">
      <Icon className="size-3.5" style={dir ? { color: statusInk(dir) } : undefined} aria-hidden />
      <span className="font-medium text-foreground">
        {pct > 0 ? "+" : ""}
        {pct}%
      </span>
      {label}
    </span>
  );
}

function StatTile({
  label,
  value,
  format,
  sub,
  spark,
  href: hrefProp,
  index,
  accent,
}: {
  label: string;
  value: number;
  format?: (n: number) => string;
  sub: React.ReactNode;
  spark?: React.ReactNode;
  href?: string;
  index: number;
  accent?: Severity;
}) {
  const can = useCan();
  const needs = hrefProp ? permissionForHref(hrefProp) : null;
  const href = needs && !can(needs) ? undefined : hrefProp; // plain tile when the user can't open the target page
  const body = (
    <Card
      size="sm"
      className={cn("h-full gap-2 px-4 transition-colors", href && "hover:bg-muted/40")}
      style={accent ? { boxShadow: `inset 3px 0 0 ${statusInk(accent)}` } : undefined}
    >
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="text-3xl leading-none font-semibold tracking-tight [&_.tabular-nums]:normal-nums">
        <CountUp value={value} format={format} />
      </div>
      <div className="min-h-5 text-xs">{sub}</div>
      {spark && <div className="-mx-1 mt-auto">{spark}</div>}
    </Card>
  );
  return (
    <Reveal index={index} className="h-full">
      {href ? (
        <Link href={href} className="block h-full rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          {body}
        </Link>
      ) : (
        body
      )}
    </Reveal>
  );
}

export function KpiTiles({ data, loading }: { data: DashboardData | null; loading: boolean }) {
  if (!data) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy={loading}>
        {[0, 1, 2, 3].map((i) => (
          <Card key={i} size="sm" className="gap-3 px-4">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-10 w-full" />
          </Card>
        ))}
      </div>
    );
  }

  const ordersSpark = data.daily.map((d) => ({ date: d.date, v: d.orders }));
  const revenueSpark = data.daily.map((d) => ({ date: d.date, v: d.revenue }));

  const items = attentionItems(data);
  const total = items.reduce((s, i) => s + i.count, 0);
  const active = items.filter((i) => i.count > 0).sort((a, b) => SEVERITY[b.severity].rank - SEVERITY[a.severity].rank);
  const worst: Severity = active[0]?.severity ?? "good";
  const delivery =
    data.deliveredRate === null ? "No completed deliveries yet" : `${Math.round(data.deliveredRate * 100)}% delivered · ${Math.round((data.returnRate ?? 0) * 100)}% returned`;

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatTile
        index={0}
        label="Orders today"
        value={data.ordersToday}
        href="/orders"
        sub={<span className="text-muted-foreground">Yesterday: {fmtInt(data.ordersYesterday)}</span>}
        spark={<Sparkline data={ordersSpark} format={(n) => `${fmtInt(n)} orders`} label="Orders per day" />}
      />
      <StatTile
        index={1}
        label="Open orders"
        value={data.openOrders}
        href="/orders"
        sub={<span className="text-muted-foreground">{delivery}</span>}
      />
      <StatTile
        index={2}
        label={`Revenue · last ${data.days} days`}
        value={data.periodRevenue}
        format={fmtRs}
        sub={<Delta now={data.periodRevenue} before={data.previous.revenue} label={`vs previous ${data.days} days`} />}
        spark={<Sparkline data={revenueSpark} format={fmtRs} label="Revenue per day" />}
      />
      <StatTile
        index={3}
        label="Needs attention"
        value={total}
        href={active[0]?.href ?? "/orders"}
        accent={worst === "good" ? undefined : worst}
        sub={
          <span className="inline-flex items-center gap-2">
            <StatusPill severity={worst} label={worst === "good" ? "All clear" : worst === "critical" ? "Action needed" : worst === "serious" ? "Needs a look" : "Review soon"} />
            {active[0] && (
              <span className="text-muted-foreground">
                {active[0].label} · {fmtInt(active[0].count)}
              </span>
            )}
          </span>
        }
      />
    </div>
  );
}
