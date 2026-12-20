import type { Stage } from "./types";

/**
 * One colour family per pipeline stage, used by badges, tab dots and row accents so a stage reads the same everywhere.
 * Always rendered together with the stage label (never colour alone). Tailwind classes for light + dark.
 */
export const STAGE_STYLES: Record<Stage, { badge: string; dot: string; hex: string }> = {
  pending: { badge: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200", dot: "bg-slate-500", hex: "#64748b" },
  inv_issue: { badge: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200", dot: "bg-red-500", hex: "#ef4444" },
  confirmed: { badge: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200", dot: "bg-sky-500", hex: "#0ea5e9" },
  courier_booking: { badge: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200", dot: "bg-indigo-500", hex: "#6366f1" },
  approval: { badge: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200", dot: "bg-amber-500", hex: "#f59e0b" },
  dispatched: { badge: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200", dot: "bg-violet-500", hex: "#8b5cf6" },
  pending_shipment: { badge: "bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-200", dot: "bg-cyan-500", hex: "#06b6d4" },
  delivered: { badge: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200", dot: "bg-emerald-500", hex: "#10b981" },
  returned: { badge: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200", dot: "bg-orange-500", hex: "#f97316" },
  cancelled: { badge: "bg-zinc-100 text-zinc-500 line-through dark:bg-zinc-800 dark:text-zinc-400", dot: "bg-zinc-400", hex: "#a1a1aa" },
};
