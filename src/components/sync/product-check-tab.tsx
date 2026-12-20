"use client";
import { useState } from "react";
import { AlertTriangle, Loader2, Search } from "lucide-react";
import { api } from "@/lib/fetcher";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ProductCheck } from "@/lib/sync/types";
import { handleAuthError } from "@/components/orders/handle-auth";
import { errText, fmtNum } from "./format";

export function ProductCheckTab() {
  const [barcode, setBarcode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<ProductCheck | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const b = barcode.trim();
    if (!b) return;
    setLoading(true);
    setError(null);
    try {
      setRes(await api<ProductCheck>(`/api/sync/product?barcode=${encodeURIComponent(b)}`));
    } catch (err) {
      setRes(null);
      if (!handleAuthError(err)) setError(errText(err));
    } finally {
      setLoading(false);
    }
  }

  const failed = res?.locations.filter((l) => l.error) ?? [];
  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="flex max-w-md gap-2">
        <Input placeholder="Enter barcode…" value={barcode} onChange={(e) => setBarcode(e.target.value)} autoFocus />
        <Button type="submit" disabled={loading || !barcode.trim()}>
          {loading ? <Loader2 className="animate-spin" /> : <Search />} Check
        </Button>
      </form>
      {loading && <p className="text-xs text-muted-foreground">Loading stock from every GTECH location…</p>}
      {error && <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      {res && (
        <div className="space-y-3">
          {failed.length > 0 && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>{failed.length} location(s) failed to load: {failed.map((f) => f.name).join(", ")}. Their stock is unknown (not zero), so the total and target below are incomplete.</span>
            </div>
          )}
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-lg border p-3">
              <div className="text-xs text-muted-foreground">Shopify</div>
              {res.shopify.found ? (
                <>
                  <div className="font-medium">{res.shopify.productTitle}</div>
                  <div className="text-sm text-muted-foreground">Current quantity: <span className="font-semibold text-foreground tabular-nums">{fmtNum(res.shopify.currentQty)}</span></div>
                </>
              ) : (
                <div className="text-sm text-muted-foreground">{res.shopify.error ? `Lookup failed: ${res.shopify.error}` : "No Shopify variant with this barcode"}</div>
              )}
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-xs text-muted-foreground">GTECH total{res.complete ? "" : " (incomplete)"}</div>
              <div className="text-2xl font-semibold tabular-nums">{fmtNum(res.gtechTotal)}</div>
              <div className="text-xs text-muted-foreground">Normalised barcode <span className="font-mono">{res.normalized}</span></div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-xs text-muted-foreground">Target Shopify quantity</div>
              <div className="text-2xl font-semibold tabular-nums">{res.targetQty === null ? "–" : fmtNum(res.targetQty)}</div>
              <div className="text-xs text-muted-foreground">{res.targetQty === null ? res.note : `GTECH total − ${res.bufferUnits} (min 0)`}</div>
            </div>
          </div>
          <div className="rounded-lg border">
            <Table>
              <TableHeader><TableRow><TableHead>GTECH location</TableHead><TableHead className="text-right">Stock</TableHead></TableRow></TableHeader>
              <TableBody>
                {res.locations.map((l) => (
                  <TableRow key={l.code}>
                    <TableCell>{l.name} <span className="font-mono text-xs text-muted-foreground">{l.code}</span></TableCell>
                    <TableCell className="text-right tabular-nums">
                      {l.error ? <span className="text-destructive" title={l.error}>Failed to load – {l.error}</span> : fmtNum(l.quantity)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow><TableCell className="font-medium">Total (loaded locations)</TableCell><TableCell className="text-right font-semibold tabular-nums">{fmtNum(res.gtechTotal)}</TableCell></TableRow>
              </TableFooter>
            </Table>
          </div>
        </div>
      )}
    </div>
  );
}
