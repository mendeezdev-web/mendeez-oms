"use client";

import { useRef, useState } from "react";
import type { DashboardData } from "@/lib/dashboard/types";
import { cn } from "@/lib/utils";
import { ChartPanel } from "./chart-panel";
import { fmtInt, fmtPct, fmtRs } from "./format";

interface Part {
  key: string;
  label: string;
  count: number;
  value: number;
  /** CSS colour (a token) for the mark; text never wears it */
  color: string;
}

/**
 * One whole split into parts: a thin segmented bar (2px surface gaps, fully rounded ends, no text on it) with the
 * figures in the legend beside it. Hover/focus a segment or a legend row for the tooltip; zero parts draw nothing.
 */
function SegmentedBar({ parts, unit }: { parts: Part[]; unit: string }) {
  const [active, setActive] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const total = parts.reduce((s, p) => s + p.count, 0);
  const shown = parts.filter((p) => p.count > 0);
  const hovered = parts.find((p) => p.key === active);

  // Tooltip x = centre of the active segment, as a % of the bar width.
  let before = 0;
  let centre = 0;
  for (const p of shown) {
    if (p.key === active) centre = ((before + p.count / 2) / total) * 100;
    before += p.count;
  }

  if (total === 0) return <p className="py-6 text-sm text-muted-foreground">No orders in this period.</p>;

  return (
    <div className="space-y-4">
      <div ref={wrap} className="relative pt-1">
        {hovered && (
          <div
            role="tooltip"
            className="pointer-events-none absolute bottom-full z-10 mb-1 -translate-x-1/2 rounded-lg border bg-popover px-3 py-2 text-xs whitespace-nowrap shadow-md"
            style={{ left: `clamp(60px, ${centre}%, calc(100% - 60px))` }}
          >
            <div className="text-muted-foreground">{hovered.label}</div>
            <div className="text-sm font-semibold text-foreground">
              {fmtInt(hovered.count)} {unit}
              {hovered.count === 1 ? "" : "s"} · {fmtPct(hovered.count, total)}
            </div>
            <div className="text-foreground">{fmtRs(hovered.value)}</div>
          </div>
        )}
        <div
          className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full"
          role="img"
          aria-label={parts.map((p) => `${p.label}: ${p.count} (${fmtPct(p.count, total)})`).join(", ")}
        >
          {shown.map((p) => (
            <div
              key={p.key}
              tabIndex={0}
              className={cn(
                "h-full min-w-1 origin-left transition-opacity duration-200 outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:animate-in motion-safe:slide-in-from-left-2 motion-safe:fade-in-0 motion-safe:duration-700",
                active && active !== p.key && "opacity-45",
              )}
              style={{ flexGrow: p.count, flexBasis: 0, background: p.color }}
              onPointerEnter={() => setActive(p.key)}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive(p.key)}
              onBlur={() => setActive(null)}
            />
          ))}
        </div>
      </div>

      <ul className="space-y-1.5">
        {parts.map((p) => (
          <li
            key={p.key}
            className={cn("flex items-center gap-2 rounded-md px-1.5 py-0.5 text-sm transition-colors", active === p.key && "bg-muted")}
            onPointerEnter={() => p.count > 0 && setActive(p.key)}
            onPointerLeave={() => setActive(null)}
          >
            <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: p.color }} aria-hidden />
            <span className="text-foreground">{p.label}</span>
            <span className="ml-auto font-semibold tabular-nums">{fmtInt(p.count)}</span>
            <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">{fmtPct(p.count, total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function tableRows(parts: Part[]) {
  const total = parts.reduce((s, p) => s + p.count, 0);
  return parts.map((p) => ({ key: p.key, cells: [p.label, fmtInt(p.count), fmtPct(p.count, total), fmtRs(p.value)] }));
}
const COLUMNS = (first: string) => [{ label: first }, { label: "Orders", align: "right" as const }, { label: "Share", align: "right" as const }, { label: "Value", align: "right" as const }];

export function PaymentMixCard({ data }: { data: DashboardData }) {
  const parts: Part[] = [
    { key: "cod", label: "Cash on delivery", count: data.payment.COD.count, value: data.payment.COD.value, color: "var(--chart-1)" },
    { key: "prepaid", label: "Prepaid", count: data.payment.Prepaid.count, value: data.payment.Prepaid.value, color: "var(--chart-2)" },
  ];
  const total = parts[0].count + parts[1].count;
  const lead = parts[0].count >= parts[1].count ? parts[0] : parts[1];
  const description = total === 0 ? `No orders in the last ${data.days} days` : `${fmtPct(lead.count, total)} of orders are ${lead.label.toLowerCase()} · ${fmtRs(parts[0].value + parts[1].value)}`;
  return (
    <ChartPanel title="Payment mix" description={description} columns={COLUMNS("Method")} rows={tableRows(parts)}>
      <SegmentedBar parts={parts} unit="order" />
    </ChartPanel>
  );
}

export function CourierSplitCard({ data }: { data: DashboardData }) {
  const parts: Part[] = [
    { key: "postex", label: "PostEx", count: data.courier.postex.count, value: data.courier.postex.value, color: "var(--chart-1)" },
    { key: "mnp", label: "M&P", count: data.courier.mnp.count, value: data.courier.mnp.value, color: "var(--chart-2)" },
    { key: "none", label: "Not booked", count: data.courier.none.count, value: data.courier.none.value, color: "var(--viz-axis)" },
  ];
  const total = parts.reduce((s, p) => s + p.count, 0);
  const booked = parts[0].count + parts[1].count;
  const description = total === 0 ? `No orders in the last ${data.days} days` : `${fmtPct(booked, total)} booked with a courier · ${fmtInt(parts[2].count)} not yet booked`;
  return (
    <ChartPanel title="Courier split" description={description} columns={COLUMNS("Courier")} rows={tableRows(parts)}>
      <SegmentedBar parts={parts} unit="order" />
    </ChartPanel>
  );
}
