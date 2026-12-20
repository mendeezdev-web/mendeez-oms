/**
 * All slip CSS lives here as one string so print geometry is exact and independent of Tailwind.
 * Label stock: 6.9in x 3.6in. System fonts only (no web fonts, no CDN).
 */
export const SLIP_CSS = `
@page { size: 6.9in 3.6in; margin: 0; }

.sl-root { font-family: Arial, Helvetica, "Segoe UI", "Liberation Sans", sans-serif; color: #000; }
.sl-mono { font-family: "Courier New", Consolas, "Liberation Mono", monospace; }

.sl-sheet { display: flex; flex-direction: column; align-items: center; gap: 0.25in; padding: 0.25in 0 0.5in; }

.sl {
  box-sizing: border-box; width: 6.9in; height: 3.6in; padding: 0.1in 0.12in; overflow: hidden;
  background: #fff; color: #000; font-size: 9pt; line-height: 1.15; font-weight: 700;
  display: grid; grid-template-rows: 0.38in 0.98in 0.64in minmax(0, 1fr); row-gap: 0.045in;
  break-inside: avoid; page-break-inside: avoid;
}
.sl * { box-sizing: border-box; }
.sl svg { display: block; }

/* header */
.sl-head { display: flex; align-items: center; justify-content: space-between; gap: 0.1in; border-bottom: 1.5pt solid #000; padding-bottom: 0.04in; min-width: 0; }
.sl-brand { background: #000; color: #fff; font-family: "Arial Black", Arial, Helvetica, sans-serif; font-weight: 900; font-size: 19pt; line-height: 1; letter-spacing: 0.2em; padding: 0.045in 0.04in 0.045in 0.12in; white-space: nowrap; }
.sl-courier { font-size: 11pt; font-weight: 800; white-space: nowrap; }
.sl-courier small { font-size: 9pt; font-weight: 700; }
.sl-pay { font-size: 14pt; font-weight: 900; white-space: nowrap; padding: 0.03in 0.1in; border: 1.5pt solid #000; line-height: 1.1; }
.sl-pay.cod { background: #000; color: #fff; }

/* code bands */
.sl-band { display: grid; min-height: 0; column-gap: 0.1in; border-bottom: 1pt solid #000; padding-bottom: 0.04in; }
.sl-band-track { grid-template-columns: minmax(0, 1fr) 0.92in; }
.sl-band-order { grid-template-columns: 1.55in minmax(0, 1fr) 0.6in; align-items: center; }
.sl-col { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.sl-label { font-size: 9pt; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; }
.sl-track-line { display: flex; align-items: baseline; gap: 0.1in; height: 0.32in; overflow: hidden; white-space: nowrap; }
.sl-track-no { font-size: 21pt; font-weight: 900; letter-spacing: 0.04em; line-height: 1.05; }
.sl-barbox { background: #fff; padding: 0 0.1in; height: 0.58in; }
.sl-barbox > div { height: 100%; }
.sl-qr { background: #fff; width: 100%; aspect-ratio: 1 / 1; align-self: start; }
.sl-qr-sm { width: 0.6in; height: 0.6in; background: #fff; }

.sl-notbooked { display: flex; flex-direction: column; align-items: center; justify-content: center; border: 2.5pt dashed #000; height: 100%; font-weight: 900; text-align: center; line-height: 1.05; }
.sl-notbooked b { font-size: 24pt; letter-spacing: 0.12em; }
.sl-notbooked span { font-size: 9pt; font-weight: 700; }

.sl-ord-id { font-size: 26pt; font-weight: 900; line-height: 1; white-space: nowrap; overflow: hidden; }
.sl-ord-id.md { font-size: 21pt; }
.sl-ord-id.sm { font-size: 16pt; }
.sl-ord-id.xs { font-size: 12pt; }

/* consignee + items */
.sl-body { display: grid; grid-template-columns: minmax(0, 1fr) 2.45in; column-gap: 0.12in; min-height: 0; overflow: hidden; }
.sl-name { font-size: 12pt; font-weight: 900; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sl-phone { font-size: 11pt; font-weight: 800; line-height: 1.2; letter-spacing: 0.02em; }
.sl-addr { font-size: 9.5pt; font-weight: 700; line-height: 1.15; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; line-clamp: 3; overflow: hidden; word-break: break-word; }
.sl-city { font-size: 11pt; font-weight: 900; text-transform: uppercase; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sl-items { border: 1pt solid #000; padding: 0.03in 0.06in; min-height: 0; overflow: hidden; display: flex; flex-direction: column; }
.sl-item { font-size: 9pt; font-weight: 700; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sl-foot { margin-top: auto; font-size: 9pt; font-weight: 800; white-space: nowrap; border-top: 1pt solid #000; padding-top: 0.02in; }

/* screen-only toolbar */
.sl-toolbar { position: sticky; top: 0; z-index: 10; display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; padding: 0.6rem 1rem; background: #111827; color: #fff; font: 600 14px Arial, Helvetica, sans-serif; }
.sl-toolbar button, .sl-toolbar a { font: 600 14px Arial, Helvetica, sans-serif; border-radius: 6px; padding: 0.4rem 0.9rem; cursor: pointer; text-decoration: none; }
.sl-toolbar .primary { background: #fff; color: #111827; border: 0; }
.sl-toolbar .ghost { background: transparent; color: #fff; border: 1px solid #6b7280; }
.sl-toolbar label { display: inline-flex; align-items: center; gap: 0.4rem; font-weight: 500; cursor: pointer; }
.sl-screen { min-height: 100vh; background: #9ca3af; }
.sl-screen .sl { box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35); }
.sl-msg { padding: 3rem 1rem; text-align: center; font: 500 16px Arial, Helvetica, sans-serif; color: #111827; }

/* On-screen chrome follows the app theme; the slip itself (.sl) stays black on white. */
@media screen {
  .dark .sl-toolbar { background: #0a0a0a; border-bottom: 1px solid #262626; }
  .dark .sl-toolbar .primary { background: #e5e5e5; color: #0a0a0a; }
  .dark .sl-toolbar .ghost { border-color: #525252; }
  .dark .sl-screen { background: #2a2a2a; }
  .dark .sl-screen .sl { box-shadow: 0 2px 14px rgba(0, 0, 0, 0.6); }
  .dark .sl-msg { color: #e5e5e5; }
}

@media print {
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .sl-toolbar, .sl-msg { display: none !important; }
  .sl-screen { background: #fff; min-height: 0; }
  .sl-sheet { display: block; padding: 0; gap: 0; }
  .sl { box-shadow: none !important; break-after: page; page-break-after: always; margin: 0; }
  .sl:last-child { break-after: auto; page-break-after: auto; }
}
`;
