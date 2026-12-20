import type { Order } from "@/lib/types";

export function money(n: number | undefined | null): string {
  const v = Number(n ?? 0);
  return `Rs ${v.toLocaleString("en-PK", { maximumFractionDigits: 2 })}`;
}

export function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function fmtTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${fmtDate(iso)}, ${fmtTime(iso)}`;
}

export function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : "Something went wrong";
}

export function itemsSubtotal(items: Order["items"]): number {
  return items.reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.quantity) || 0), 0);
}

export function totalQty(items: Order["items"]): number {
  return items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
}
