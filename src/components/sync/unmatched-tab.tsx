"use client";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { api } from "@/lib/fetcher";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { UnmatchedReport } from "@/lib/sync/types";
import { redirectOn401 } from "@/components/orders/handle-auth";
import { errText, fmtDate, fmtNum } from "./format";

const PAGE_SIZE = 50;

export function UnmatchedTab({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<UnmatchedReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [pageState, setPageState] = useState({ key: "", page: 1 });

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

  // Page resets to 1 when the search changes.
  const page = pageState.key === q ? pageState.page : 1;
  const setPage = (p: number) => setPageState({ key: q, page: p });
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const from = (page - 1) * PAGE_SIZE;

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
              {filtered.slice(from, from + PAGE_SIZE).map((i) => (
                <TableRow key={i.barcode}>
                  <TableCell className="font-mono text-xs">{i.barcode}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtNum(i.quantity)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t p-2 text-sm text-muted-foreground">
            <span>
              Showing {fmtNum(from + 1)}–{fmtNum(Math.min(from + PAGE_SIZE, filtered.length))} of {fmtNum(filtered.length)}
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                <ChevronLeft /> Previous
              </Button>
              <span className="tabular-nums">
                Page {page} of {pageCount}
              </span>
              <Button variant="outline" size="sm" aria-label="Next page" disabled={page >= pageCount} onClick={() => setPage(page + 1)}>
                Next <ChevronRight />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
