"use client";
import type { CodeSet } from "@/lib/slips/codes";
import { barcodeWidthIn } from "@/lib/slips/codes";
import { COURIER_LABELS, type Order } from "@/lib/types";
import { DEFAULT_PARCEL_WEIGHT_KG } from "@/lib/config";

const MAX_ITEM_LINES = 4;
const TITLE_MAX = 20;

function clip(s: string, n: number) {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t;
}

/** "2x Linen Shirt (L) [PJ-34-4]" lines, max 4 incl. a "+N more" line. */
export function itemLines(order: Order): { lines: string[]; pieces: number } {
  const pieces = order.items.reduce((s, i) => s + (i.quantity || 0), 0);
  const all = order.items.map((i) => {
    const title = clip(i.title + (i.variantTitle && i.variantTitle !== "Default Title" ? ` (${i.variantTitle})` : ""), TITLE_MAX);
    return `${i.quantity}× ${title}${i.barcode ? ` [${i.barcode}]` : ""}`;
  });
  if (all.length <= MAX_ITEM_LINES) return { lines: all, pieces };
  const shown = all.slice(0, MAX_ITEM_LINES - 1);
  shown.push(`+${all.length - shown.length} more items`);
  return { lines: shown, pieces };
}

function money(n: number) {
  return Math.round(n).toLocaleString("en-US");
}

export function formatSlipDate(d: Date) {
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export interface SlipCodes {
  tracking?: CodeSet;
  order?: CodeSet;
}

/** One 6.9in x 3.6in dispatch slip. Mendeez branding only. Barcodes/QR are inline vector SVG. */
export function Slip({ order, codes, dateLabel }: { order: Order; codes: SlipCodes; dateLabel: string }) {
  const tn = order.trackingNumber?.trim();
  const { lines, pieces } = itemLines(order);
  const isCod = order.payment === "COD";
  const idCls = order.id.length <= 6 ? "" : order.id.length <= 8 ? "md" : order.id.length <= 10 ? "sm" : "xs";
  const courier = order.courier ? COURIER_LABELS[order.courier] : "—";

  return (
    <section className="sl" data-order={order.id}>
      <header className="sl-head">
        <div className="sl-brand">MENDEEZ</div>
        <div className="sl-courier">
          <small>COURIER </small>
          {courier}
        </div>
        <div className={`sl-pay ${isCod ? "cod" : ""}`}>{isCod ? `COD Rs. ${money(order.codAmount || order.total)}` : "PREPAID"}</div>
      </header>

      {tn ? (
        <div className="sl-band sl-band-track">
          <div className="sl-col">
            <div className="sl-track-line">
              <span className="sl-label">Tracking</span>
              <span className="sl-track-no sl-mono" style={tn.length > 22 ? { fontSize: "12pt" } : tn.length > 16 ? { fontSize: "16pt" } : undefined}>{tn}</span>
            </div>
            <div className="sl-barbox" style={codes.tracking ? { width: `${barcodeWidthIn(codes.tracking.bar.modules, 5.4) + 0.2}in` } : undefined}>
              {codes.tracking && <div dangerouslySetInnerHTML={{ __html: codes.tracking.bar.svg }} />}
            </div>
          </div>
          <div className="sl-qr" dangerouslySetInnerHTML={{ __html: codes.tracking?.qr ?? "" }} />
        </div>
      ) : (
        <div className="sl-band">
          <div className="sl-notbooked">
            <b>NOT BOOKED</b>
            <span>No courier tracking number yet — book this order before dispatch</span>
          </div>
        </div>
      )}

      <div className="sl-band sl-band-order">
        <div className="sl-col">
          <span className="sl-label">Order</span>
          <span className={`sl-ord-id ${idCls}`}>#{order.id}</span>
        </div>
        <div className="sl-barbox" style={{ height: "0.5in", width: codes.order ? `${barcodeWidthIn(codes.order.bar.modules, 3.7) + 0.2}in` : undefined, justifySelf: "center" }}>
          {codes.order && <div dangerouslySetInnerHTML={{ __html: codes.order.bar.svg }} />}
        </div>
        <div className="sl-qr-sm" dangerouslySetInnerHTML={{ __html: codes.order?.qr ?? "" }} />
      </div>

      <div className="sl-body">
        <div className="sl-col">
          <div className="sl-name">{order.customerName || "—"}</div>
          <div className="sl-phone sl-mono">{order.phone || "—"}</div>
          <div className="sl-addr">{order.address || "—"}</div>
          <div className="sl-city">{order.city || "— CITY MISSING —"}</div>
        </div>
        <div className="sl-items">
          <div className="sl-item" style={{ fontWeight: 900 }}>
            ITEMS · {pieces} pc{pieces === 1 ? "" : "s"}
          </div>
          {lines.map((l, i) => (
            <div key={i} className="sl-item">
              {l}
            </div>
          ))}
          <div className="sl-foot">
            {DEFAULT_PARCEL_WEIGHT_KG} kg · {dateLabel}
          </div>
        </div>
      </div>
    </section>
  );
}
