"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, LabelList, Tooltip, XAxis, YAxis } from "recharts";
import { ChartContainer } from "@/components/ui/chart";
import { useReducedMotion } from "@/components/charts/use-reduced-motion";
import type { DashboardData } from "@/lib/dashboard/types";
import { STAGES, STAGE_LABELS, type Stage } from "@/lib/types";
import { ChartPanel } from "./chart-panel";
import { fmtHours, fmtInt, fmtPct } from "./format";

interface Row {
  stage: Stage;
  label: string;
  count: number;
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-sm font-semibold">{value}</div>
    </div>
  );
}

export function PipelineCard({ data }: { data: DashboardData }) {
  const reduced = useReducedMotion();
  const router = useRouter();
  const rows = useMemo<Row[]>(() => STAGES.map((s) => ({ stage: s, label: STAGE_LABELS[s], count: data.stageCounts[s] })), [data.stageCounts]);

  const open = rows.filter((r) => r.stage !== "delivered" && r.stage !== "returned" && r.stage !== "cancelled");
  const biggest = open.reduce((b, r) => (r.count > b.count ? r : b), open[0]);
  const description =
    data.totalOrders === 0
      ? "No orders yet"
      : biggest.count === 0
        ? `All ${fmtInt(data.totalOrders)} orders are closed`
        : `Biggest open queue: ${biggest.label} — ${fmtInt(biggest.count)} of ${fmtInt(data.openOrders)} open orders`;

  return (
    <ChartPanel
      title="Pipeline"
      description={description}
      columns={[{ label: "Stage" }, { label: "Orders", align: "right" }, { label: "Share", align: "right" }]}
      rows={rows.map((r) => ({
        key: r.stage,
        cells: [{ text: r.label, href: `/orders?stage=${r.stage}` }, fmtInt(r.count), fmtPct(r.count, data.totalOrders)],
      }))}
      footer={
        <div className="mt-4 grid grid-cols-3 gap-4 border-t pt-3">
          <Mini label="Delivered rate" value={data.deliveredRate === null ? "–" : `${Math.round(data.deliveredRate * 100)}%`} />
          <Mini label="Return rate" value={data.returnRate === null ? "–" : `${Math.round(data.returnRate * 100)}%`} />
          <Mini label="Avg. time to deliver" value={data.avgHoursToDeliver === null ? "–" : fmtHours(data.avgHoursToDeliver)} />
        </div>
      }
    >
      <ChartContainer
        config={{ count: { label: "Orders", color: "var(--chart-1)" } }}
        className="aspect-auto h-80 w-full"
        role="img"
        aria-label={`Bar chart of orders per pipeline stage. ${description}. Click a bar to open that stage; use View as table for exact values.`}
      >
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 36, bottom: 4, left: 0 }} barCategoryGap={6}>
          <CartesianGrid horizontal={false} stroke="var(--viz-grid)" strokeWidth={1} />
          <XAxis type="number" hide domain={[0, "dataMax"]} allowDecimals={false} />
          <YAxis
            type="category"
            dataKey="label"
            width={128}
            tickLine={false}
            axisLine={{ stroke: "var(--viz-grid)" }}
            tick={{ fill: "var(--viz-text)", fontSize: 12 }}
            interval={0}
          />
          <Tooltip
            cursor={{ fill: "var(--viz-grid)", fillOpacity: 0.5 }}
            isAnimationActive={false}
            content={({ active, payload }) => {
              const r = active ? (payload?.[0]?.payload as Row | undefined) : undefined;
              if (!r) return null;
              return (
                <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                  <div className="text-muted-foreground">{r.label}</div>
                  <div className="text-sm font-semibold text-foreground">
                    {fmtInt(r.count)} order{r.count === 1 ? "" : "s"} · {fmtPct(r.count, data.totalOrders)}
                  </div>
                  <div className="mt-1 text-muted-foreground">Click to open</div>
                </div>
              );
            }}
          />
          <Bar
            dataKey="count"
            fill="var(--chart-1)"
            barSize={18}
            maxBarSize={24}
            radius={[0, 4, 4, 0]}
            cursor="pointer"
            activeBar={{ fill: "var(--chart-1)", fillOpacity: 0.78 }}
            onClick={(d) => {
              const stage = (d as unknown as Row).stage;
              if (stage) router.push(`/orders?stage=${stage}`);
            }}
            isAnimationActive={!reduced}
            animationDuration={700}
            animationEasing="ease-out"
          >
            <LabelList dataKey="count" position="right" fill="var(--foreground)" fontSize={12} fontWeight={600} formatter={(v: unknown) => fmtInt(Number(v))} />
          </Bar>
        </BarChart>
      </ChartContainer>
    </ChartPanel>
  );
}
