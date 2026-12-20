"use client";

import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { ChartContainer } from "@/components/ui/chart";
import { useReducedMotion } from "@/components/charts/use-reduced-motion";
import type { DashboardData } from "@/lib/dashboard/types";
import { ChartPanel } from "./chart-panel";
import { fmtCompact, fmtDay, fmtInt, fmtRs } from "./format";
import { Segmented } from "./segmented";

type Metric = "orders" | "revenue";

interface Pt {
  date: string;
  label: string;
  orders: number;
  revenue: number;
}

export function OrdersPerDayCard({ data }: { data: DashboardData }) {
  const reduced = useReducedMotion();
  const [metric, setMetric] = useState<Metric>("orders");
  const points = useMemo<Pt[]>(() => data.daily.map((d) => ({ ...d, label: fmtDay(d.date) })), [data.daily]);

  const peak = points.reduce((b, p) => (p[metric] > b[metric] ? p : b), points[0]);
  const fmt = metric === "orders" ? (n: number) => `${fmtInt(n)} order${n === 1 ? "" : "s"}` : fmtRs;
  const total = metric === "orders" ? data.periodOrders : data.periodRevenue;
  const description =
    !peak || peak[metric] === 0
      ? `No orders in the last ${data.days} days`
      : `Peak: ${fmt(peak[metric])} on ${peak.label} · ${metric === "orders" ? fmtInt(total) + " orders" : fmtRs(total)} in ${data.days} days`;

  const last = points.length - 1;

  return (
    <ChartPanel
      title="Orders per day"
      description={description}
      actions={
        <Segmented
          label="Metric"
          value={metric}
          onChange={setMetric}
          options={[
            { value: "orders", label: "Orders" },
            { value: "revenue", label: "Revenue" },
          ]}
        />
      }
      columns={[{ label: "Day" }, { label: "Orders", align: "right" }, { label: "Revenue", align: "right" }]}
      rows={points.map((p) => ({ key: p.date, cells: [p.label, fmtInt(p.orders), fmtRs(p.revenue)] }))}
    >
      <ChartContainer
        config={{ [metric]: { label: metric === "orders" ? "Orders" : "Revenue", color: "var(--chart-1)" } }}
        className="aspect-auto h-64 w-full"
        role="img"
        aria-label={`Area chart of ${metric} per day for the last ${data.days} days. ${description}. Use View as table for exact values.`}
      >
        <AreaChart data={points} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--viz-grid)" strokeWidth={1} />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={{ stroke: "var(--viz-grid)" }}
            tick={{ fill: "var(--viz-text)", fontSize: 11 }}
            tickMargin={8}
            minTickGap={28}
          />
          <YAxis
            width={metric === "revenue" ? 48 : 36}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            tick={{ fill: "var(--viz-text)", fontSize: 11 }}
            tickFormatter={(v: number) => fmtCompact(v)}
          />
          <Tooltip
            cursor={{ stroke: "var(--viz-axis)", strokeWidth: 1 }}
            isAnimationActive={false}
            content={({ active, payload }) => {
              const p = active ? (payload?.[0]?.payload as Pt | undefined) : undefined;
              if (!p) return null;
              const rows: { key: Metric; text: string }[] = [
                { key: "orders", text: `${fmtInt(p.orders)} order${p.orders === 1 ? "" : "s"}` },
                { key: "revenue", text: fmtRs(p.revenue) },
              ];
              return (
                <div className="min-w-36 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                  <div className="mb-1 text-muted-foreground">{p.label}</div>
                  {rows.map((r) => (
                    <div key={r.key} className="flex items-center gap-2">
                      {/* line key for the plotted series; neutral key for the other */}
                      <span
                        className="h-0.5 w-3 rounded-full"
                        style={{ background: r.key === metric ? "var(--chart-1)" : "var(--viz-axis)" }}
                        aria-hidden
                      />
                      <span className={r.key === metric ? "text-sm font-semibold text-foreground" : "text-foreground"}>{r.text}</span>
                    </div>
                  ))}
                </div>
              );
            }}
          />
          <Area
            key={metric}
            type="monotone"
            dataKey={metric}
            stroke="var(--chart-1)"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="var(--chart-1)"
            fillOpacity={0.1}
            dot={(p: { cx?: number; cy?: number; index?: number }) =>
              p.index === last && p.cx !== undefined && p.cy !== undefined ? (
                <circle key="end" cx={p.cx} cy={p.cy} r={4.5} fill="var(--chart-1)" stroke="var(--viz-surface)" strokeWidth={2} />
              ) : (
                <g key={p.index} />
              )
            }
            activeDot={{ r: 4.5, fill: "var(--chart-1)", stroke: "var(--viz-surface)", strokeWidth: 2 }}
            isAnimationActive={!reduced}
            animationDuration={800}
            animationEasing="ease-out"
          />
        </AreaChart>
      </ChartContainer>
    </ChartPanel>
  );
}
