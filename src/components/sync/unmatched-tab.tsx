"use client";
import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { api } from "@/lib/fetcher";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { UnmatchedReport } from "@/lib/sync/types";
import { redirectOn401 } from "@/components/orders/handle-auth";
import { errText, fmtDate, fmtNum } from "./format";

const MAX_ROWS = 500;

export function UnmatchedTab({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<UnmatchedReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    let alive = true;
    api<UnmatchedReport>("/api/sync/reports?type=unmatched")
      .then((d) => alive && (setData(d), setError(null)))
      .catch((e) => alive && !redirectOn401(e) && setError(errText(e)));
    return () => { alive = false; };
  }, [refreshKey]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const t = q.trim().toLowerCase();
    return t ? data.items.filter((i) => i.barcode.toLowerCase().includes(t)) : data.items;
  }, [data, q]);

  if (error) return <p className="py-6 text-sm text-destructive">Could not load report: {error}</p>;
  if (!data) return <Skeleton className="h-48 w-full" />;
  if (!data.runId) return <p className="py-8 text-center text-sm text-muted-foreground">No completed sync yet – run a sync to build this list.</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {fmtNum(data.items.length)} GTECH barcodes with no Shopify variant (skipped) · from the run finished {fmtDate(data.at)}
        </p>
        <div className="relative w-64">
          <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Search barcode…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {filtered.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{data.items.length === 0 ? "Every GTECH barcode has a Shopify match." : "No barcodes match your search."}</p>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow><TableHead>GTECH barcode</TableHead><TableHead className="text-right">GTECH stock (all locations)</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {filtered.slice(0, MAX_ROWS).map((i) => (
                <TableRow key={i.barcode}>
                  <TableCell className="font-mono text-xs">{i.barcode}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtNum(i.quantity)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {filtered.length > MAX_ROWS && <p className="border-t p-2 text-center text-xs text-muted-foreground">Showing first {MAX_ROWS} of {fmtNum(filtered.length)} – refine the search to narrow down.</p>}
        </div>
      )}
    </div>
  );
}
