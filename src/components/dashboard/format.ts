export const fmtInt = (n: number) => Math.round(n).toLocaleString("en-US");
export const fmtRs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-US")}`;

/** 1,284 / 12.9K / 4.2M — one style per axis. */
export function fmtCompact(n: number) {
  const a = Math.abs(n);
  if (a >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M`;
  if (a >= 10_000) return `${+(n / 1_000).toFixed(a >= 100_000 ? 0 : 1)}K`;
  return Math.round(n).toLocaleString("en-US");
}
export const fmtRsCompact = (n: number) => `Rs ${fmtCompact(n)}`;

export const fmtPct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "0%");

/** "2026-12-12" -> "12 Dec" */
export function fmtDay(key: string) {
  return new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

export function fmtHours(h: number) {
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 48) return `${+h.toFixed(1)} h`;
  return `${+(h / 24).toFixed(1)} days`;
}

export function timeAgo(iso: string, now = Date.now()) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.floor(h / 24)} days ago`;
}
