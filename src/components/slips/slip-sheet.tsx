"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Slip, formatSlipDate, type SlipCodes } from "./slip";
import { SLIP_CSS } from "./slip-styles";
import { buildCodes, type CodeSet } from "@/lib/slips/codes";
import type { Order } from "@/lib/types";

interface SlipsResponse {
  orders: Order[];
  missing: string[];
}

/** Chrome-free bulk slip view. Preview on grey in the browser; one slip per printed page (6.9in x 3.6in). */
export function SlipSheet({ ids, auto }: { ids: string[]; auto: boolean }) {
  const [data, setData] = useState<SlipsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState<Record<string, CodeSet> | null>(null);
  const [autoPrint, setAutoPrint] = useState(auto);
  const printed = useRef(false);
  const idsKey = ids.join(",");
  const dateLabel = useMemo(() => formatSlipDate(new Date()), []);

  useEffect(() => {
    let dead = false;
    if (!idsKey) return;
    fetch(`/api/slips?ids=${encodeURIComponent(idsKey)}`)
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j?.error ?? `Request failed (${r.status})`);
        return j as SlipsResponse;
      })
      .then((j) => !dead && setData(j))
      .catch((e: Error) => !dead && setError(e.message));
    return () => {
      dead = true;
    };
  }, [idsKey]);

  // Generate every distinct barcode/QR value locally (vector SVG) once the orders are known.
  useEffect(() => {
    if (!data) return;
    let dead = false;
    const texts = new Set<string>();
    for (const o of data.orders) {
      texts.add(o.id);
      if (o.trackingNumber?.trim()) texts.add(o.trackingNumber.trim());
    }
    Promise.all([...texts].map(async (t) => [t, await buildCodes(t)] as const))
      .then((pairs) => !dead && setCodes(Object.fromEntries(pairs)))
      .catch((e: Error) => !dead && setError(`Could not generate barcodes: ${e.message}`));
    return () => {
      dead = true;
    };
  }, [data]);

  const ready = !!data && !!codes && data.orders.length > 0;

  useEffect(() => {
    if (ready && autoPrint && !printed.current) {
      printed.current = true;
      const t = setTimeout(() => window.print(), 500);
      return () => clearTimeout(t);
    }
  }, [ready, autoPrint]);

  const orders = data?.orders ?? [];
  const slipCodes = (o: Order): SlipCodes => ({ tracking: o.trackingNumber?.trim() ? codes?.[o.trackingNumber.trim()] : undefined, order: codes?.[o.id] });

  return (
    <div className="sl-root sl-screen">
      <style dangerouslySetInnerHTML={{ __html: SLIP_CSS }} />
      <div className="sl-toolbar">
        <strong>Dispatch slips</strong>
        <span>
          {ids.length === 0 ? "No orders selected" : data ? `${orders.length} slip${orders.length === 1 ? "" : "s"} · 6.9 × 3.6 in` : "Loading…"}
        </span>
        {data && data.missing.length > 0 && <span style={{ color: "#fca5a5" }}>Not found: {data.missing.join(", ")}</span>}
        <span style={{ flex: 1 }} />
        <label>
          <input type="checkbox" checked={autoPrint} onChange={(e) => setAutoPrint(e.target.checked)} /> Auto-print on open
        </label>
        <button className="primary" disabled={!ready} onClick={() => window.print()} style={{ opacity: ready ? 1 : 0.5 }}>
          Print {orders.length > 1 ? `all ${orders.length}` : ""}
        </button>
        <button className="ghost" onClick={() => window.close()}>
          Close
        </button>
      </div>

      {error ? (
        <div className="sl-msg">{error}</div>
      ) : ids.length === 0 ? (
        <div className="sl-msg">No order ids given. Open /print/slips?ids=1001,1002</div>
      ) : !data ? (
        <div className="sl-msg">Loading orders…</div>
      ) : orders.length === 0 ? (
        <div className="sl-msg">No orders found for: {ids.join(", ")}</div>
      ) : (
        <div className="sl-sheet">
          {orders.map((o) => (
            <Slip key={o.id} order={o} codes={slipCodes(o)} dateLabel={dateLabel} />
          ))}
        </div>
      )}
    </div>
  );
}
