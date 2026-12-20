import type { CourierId, PaymentMethod, Stage, SyncSummary } from "@/lib/types";

/** Business timezone: Pakistan (UTC+5, no DST). Day buckets are cut in this zone so "today" matches the shop floor. */
export const TZ_OFFSET_MS = 5 * 3_600_000;

export interface DailyPoint {
  /** yyyy-mm-dd in business time */
  date: string;
  orders: number;
  revenue: number;
}

export interface CountValue {
  count: number;
  value: number;
}

export interface DashboardSync {
  runId: string;
  status: SyncSummary["status"];
  trigger: SyncSummary["trigger"];
  startedAt: string;
  finishedAt?: string;
  updated: number;
  setToZero: number;
  unchanged: number;
  skipped: number;
  errors: number;
  message?: string;
}

export interface DashboardData {
  /** true when the table has more rows than the dashboard reads; totals then cover only the newest orders */
  truncated?: boolean;
  generatedAt: string;
  days: number;
  totalOrders: number;
  /** All 10 stages, all time. */
  stageCounts: Record<Stage, number>;
  /** Last N days, oldest first, gaps filled with zeros. Cancelled orders excluded. */
  daily: DailyPoint[];
  ordersToday: number;
  ordersYesterday: number;
  openOrders: number;
  periodOrders: number;
  periodRevenue: number;
  previous: { orders: number; revenue: number };
  /** Period split (cancelled excluded). */
  payment: Record<PaymentMethod, CountValue>;
  courier: Record<CourierId | "none", CountValue>;
  /** Current-state problems on orders that are not yet delivered/returned/cancelled. */
  attention: { noCity: number; invIssue: number; withError: number; stalePending: number };
  /** Share of delivered among delivered+returned (0..1); null when neither exists. */
  deliveredRate: number | null;
  returnRate: number | null;
  avgHoursToDeliver: number | null;
  lastSync: DashboardSync | null;
}
