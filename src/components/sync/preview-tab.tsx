import { useEffect, useState } from "react";
import { CountUp } from "@/components/charts/count-up";
import { useReducedMotion } from "@/components/charts/use-reduced-motion";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { DryRunResult } from "@/lib/sync/types";
import { fmtDate, fmtNum } from "./format";
import { VizCard, VizLegend } from "./viz";

function Pill({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border px-3 py-2">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold"><CountUp value={value} /></div>
    </div>
  );
}


const PARTS = [
  { key: "inc", label: "Increase", color: "var(--chart-1)" },
  { key: "dec", label: "Decrease", color: "var(--chart-2)" },
  { key: "zero", label: "Set to 0", color: "var(--chart-3)" },
] as const;

/** One whole (planned changes) split into three parts: tall segmented bar, legend of names, table twin. */
function ChangeMix({ result }: { result: DryRunResult }) {
  const reduced = useReducedMotion();
  const [on, setOn] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setOn(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const counts = { inc: 0, dec: 0, zero: 0 };
  for (const c of result.sample) {
    if (c.target === 0) counts.zero++;
    else if (c.target > c.current) counts.inc++;
    else if (c.target < c.current) counts.dec++;
  }
  const total = counts.inc + counts.dec + counts.zero;
  const planned = result.toUpdate + result.toZero;
  const scope = planned > result.sample.length ? `the ${fmtNum(result.sample.length)} largest of ${fmtNum(planned)} planned changes` : `all ${fmtNum(planned)} planned changes`;
  const share = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
  const lead = PARTS.reduce((a, b) => (counts[b.key] > counts[a.key] ? b : a));
  const takeaway = total === 0 ? "Shopify already matches GTECH – nothing would change." : `${share(counts[lead.key])}% of ${scope} are ${lead.label === "Set to 0" ? "set to 0" : `${lead.label.toLowerCase()}s`}.`;
  if (total === 0) return null;
  const table = (
    <Table>
      <TableHeader><TableRow><TableHead>Change type</TableHead><TableHead className="text-right">Variants</TableHead><TableHead className="text-right">Share</TableHead></TableRow></TableHeader>
      <TableBody>
        {PARTS.map((p) => <TableRow key={p.key}><TableCell>{p.label}</TableCell><TableCell className="text-right tabular-nums">{fmtNum(counts[p.key])}</TableCell><TableCell className="text-right tabular-nums">{share(counts[p.key])}%</TableCell></TableRow>)}
      </TableBody>
    </Table>
  );
  return (
    <VizCard title="Planned changes" takeaway={takeaway} table={table} height={64}>
      <div className="space-y-2">
        <div role="img" aria-label={`Planned changes: ${PARTS.map((p) => `${p.label} ${counts[p.key]}`).join(", ")}`} className="flex h-7 w-full gap-0.5">
          {PARTS.map((p, i) => {
            const n = counts[p.key];
            if (n === 0) return null;
            const pctNum = share(n);
            return (
              <Tooltip key={p.key}>
                <TooltipTrigger
                  render={<div tabIndex={0} className="flex min-w-1 items-center overflow-hidden px-2 text-xs font-semibold text-white outline-none transition-[flex-grow,filter] duration-700 ease-out hover:brightness-110 focus-visible:brightness-110 motion-reduce:transition-none" />}
                  style={{ flexGrow: reduced || on ? n : 0, flexBasis: 0, background: p.color, borderRadius: 4, marginLeft: i === 0 ? 0 : undefined }}
                >
                  {pctNum >= 12 ? `${pctNum}%` : null}
                </TooltipTrigger>
                <TooltipContent>{p.label}: {fmtNum(n)} ({pctNum}%)</TooltipContent>
              </Tooltip>
            );
          })}
        </div>
        <VizLegend items={PARTS.map((p) => ({ label: p.label, color: p.color }))} />
      </div>
    </VizCard>
  );
}

export function PreviewTab({ result, loading, error }: { result: DryRunResult | null; loading: boolean; error: string | null }) {
  if (loading) return <div className="space-y-3"><Skeleton className="h-16 w-full" /><Skeleton className="h-48 w-full" /><p className="text-xs text-muted-foreground">Loading GTECH stock from every location and the Shopify catalog – this can take a while…</p></div>;
  if (error) return <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">Preview failed: {error}</p>;
  if (!result) return <p className="py-8 text-center text-sm text-muted-foreground">Click “Preview changes (dry run)” to see what the next sync would change. Nothing is written.</p>;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <Pill label="Would update" value={result.toUpdate} />
        <Pill label="Would set to 0" value={result.toZero} />
        <Pill label="Unchanged" value={result.unchanged} />
        <Pill label="Skipped (unmatched GTECH)" value={result.skipped} />
        <Pill label="Shopify variants w/o barcode" value={result.noBarcode} />
        <Pill label="Total variants" value={result.totalVariants} />
      </div>
      <ChangeMix result={result} />
      <p className="text-xs text-muted-foreground">
        Generated {fmtDate(result.generatedAt)} · {result.locationsUsed} active GTECH locations · buffer {result.bufferUnits} · Shopify units {fmtNum(result.shopifyUnits)} → {fmtNum(result.targetUnits)} after sync.
        {result.toUpdate + result.toZero > result.sample.length && ` Showing the ${result.sample.length} largest of ${fmtNum(result.toUpdate + result.toZero)} changes.`}
      </p>
      {result.sample.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Shopify already matches GTECH – nothing to change.</p>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Barcode</TableHead>
                <TableHead>Product</TableHead>
                <TableHead className="text-right">GTECH total</TableHead>
                <TableHead className="text-right">Shopify now</TableHead>
                <TableHead className="text-right">After sync</TableHead>
                <TableHead className="text-right">Change</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.sample.map((c, i) => {
                const diff = c.target - c.current;
                const loc = Object.entries(c.perLocation);
                return (
                  <TableRow key={`${c.barcode}-${i}`}>
                    <TableCell className="font-mono text-xs">{c.barcode || <span className="text-muted-foreground">(none)</span>}</TableCell>
                    <TableCell className="max-w-72 truncate" title={c.product}>{c.product}{!c.matched && <span className="ml-2 text-xs text-muted-foreground">no GTECH match</span>}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {loc.length ? (
                        <Tooltip>
                          <TooltipTrigger render={<span className="cursor-help underline decoration-dotted" />}>{fmtNum(c.gtechTotal)}</TooltipTrigger>
                          <TooltipContent>
                            <div className="space-y-0.5">{loc.map(([n, q]) => <div key={n} className="flex justify-between gap-4"><span>{n}</span><span className="tabular-nums">{q}</span></div>)}</div>
                          </TooltipContent>
                        </Tooltip>
                      ) : fmtNum(c.gtechTotal)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{fmtNum(c.current)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{fmtNum(c.target)}</TableCell>
                    <TableCell className={`text-right tabular-nums ${diff > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}`}>{diff > 0 ? `+${diff}` : diff}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
