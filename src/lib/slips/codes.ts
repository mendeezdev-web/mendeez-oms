/**
 * Client-side vector barcode / QR generation for dispatch slips. Everything is generated locally as inline SVG
 * (no CDN, no images, no network) so it prints sharp at any DPI.
 */
import { toSVG } from "bwip-js/browser";
import QRCode from "qrcode";

export interface Code128 {
  /** Inner SVG markup (viewBox in barcode modules, stretched to its CSS box with preserveAspectRatio="none"). */
  svg: string;
  /** Width in modules (1 module = narrowest bar). */
  modules: number;
}

const DPI = 203; // typical thermal label printer; used to snap module width to whole printer dots

/** Code128 as SVG string. */
export function code128(text: string): Code128 {
  const raw = toSVG({ bcid: "code128", text, scale: 1, height: 10, includetext: false, paddingwidth: 0, paddingheight: 0 });
  const m = raw.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  const modules = m ? Number(m[1]) : 100;
  const svg = raw.replace("<svg ", '<svg width="100%" height="100%" preserveAspectRatio="none" shape-rendering="crispEdges" ');
  return { svg, modules };
}

/**
 * Width (inches) so each module is a whole number of printer dots (6..1 dots) while staying under maxIn.
 * Crisp bars on 203dpi thermal printers; still perfectly fine on laser/inkjet.
 */
export function barcodeWidthIn(modules: number, maxIn: number): number {
  for (const dots of [6, 5, 4, 3, 2, 1]) {
    const w = (modules * dots) / DPI;
    if (w <= maxIn) return w;
  }
  return maxIn;
}

export async function qrSvg(text: string): Promise<string> {
  const raw = await QRCode.toString(text, { type: "svg", margin: 0, errorCorrectionLevel: "M" });
  return raw.replace("<svg ", '<svg width="100%" height="100%" preserveAspectRatio="xMidYMid meet" ');
}

export interface CodeSet {
  bar: Code128;
  qr: string;
}
export async function buildCodes(text: string): Promise<CodeSet> {
  return { bar: code128(text), qr: await qrSvg(text) };
}
