import type { Row } from "@/lib/store";
import { STAGES, type CourierId, type PaymentMethod, type Stage } from "@/lib/types";
import { TZ_OFFSET_MS, type CountValue, type DailyPoint, type DashboardData, type DashboardSync } from "./types";

const DAY = 86_400_000;
const FINAL: readonly Stage[] = ["delivered", "returned", "cancelled"];

interface Lite {
  stage: Stage;
  total: number;
  payment: PaymentMethod;
  courier: CourierId | null;
  city: string;
  hasError: boolean;
  created: number; // epoch ms, NaN when unknown
  updated: number;
}

function toLite(r: Row): Lite {
  const stage = (STAGES as readonly string[]).includes(r.stage) ? (r.stage as Stage) : "pending";
  return {
    stage,
    total: Number(r.total ?? 0) || 0,
    payment: r.payment === "Prepaid" ? "Prepaid" : "COD",
    courier: r.courier === "postex" || r.courier === "mnp" ? r.courier : null,
    city: String(r.city ?? "").trim(),
    hasError: !!(r.last_error && String(r.last_error).trim()),
    created: r.created_at ? Date.parse(r.created_at) : NaN,
    updated: r.updated_at ? Date.parse(r.updated_at) : NaN,
  };
}

const dayKey = (ms: number) => new Date(ms + TZ_OFFSET_MS).toISOString().slice(0, 10);
const emptyCV = (): CountValue => ({ count: 0, value: 0 });
const round2 = (n: number) => Math.round(n * 100) / 100;

export function mapSyncRow(r: Row | undefined): DashboardSync | null {
  if (!r) return null;
  const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : undefined);
  return {
    runId: String(r.run_id),
    status: r.status,
    trigger: r.trigger,
    startedAt: iso(r.started_at) ?? new Date(0).toISOString(),
    finishedAt: iso(r.finished_at),
    updated: Number(r.updated ?? 0),
    setToZero: Number(r.set_to_zero ?? 0),
    unchanged: Number(r.unchanged ?? 0),
    skipped: Number(r.skipped ?? 0),
    errors: Number(r.errors ?? 0),
    message: r.message ?? undefined,
  };
}

/** Pure aggregation over raw `orders` rows (snake_case). */
export function buildDashboard(rows: Row[], lastSync: DashboardSync | null, days: number, now = Date.now()): DashboardData {
  const orders = rows.map(toLite);

  const stageCounts = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<Stage, number>;
  for (const o of orders) stageCounts[o.stage]++;

  // Day buckets (oldest first), zero-filled.
  const keys: string[] = [];
  for (let i = days - 1; i >= 0; i--) keys.push(dayKey(now - i * DAY));
  const daily: DailyPoint[] = keys.map((date) => ({ date, orders: 0, revenue: 0 }));
  const idx = new Map(keys.map((k, i) => [k, i]));
  const firstKey = keys[0];
  const prevFirstKey = dayKey(now - (2 * days - 1) * DAY);

  const payment: Record<PaymentMethod, CountValue> = { COD: emptyCV(), Prepaid: emptyCV() };
  const courier: Record<CourierId | "none", CountValue> = { postex: emptyCV(), mnp: emptyCV(), none: emptyCV() };
  const previous = { orders: 0, revenue: 0 };
  let periodOrders = 0;
  let periodRevenue = 0;

  const attention = { noCity: 0, invIssue: stageCounts.inv_issue, withError: 0, stalePending: 0 };
  let delivered = 0;
  let returned = 0;
  let hoursSum = 0;
  let hoursN = 0;
  let open = 0;

  for (const o of orders) {
    const isFinal = FINAL.includes(o.stage);
    if (!isFinal) {
      open++;
      if (!o.city) attention.noCity++;
      if (o.hasError) attention.withError++;
      if (o.stage === "pending" && Number.isFinite(o.created) && now - o.created > DAY) attention.stalePending++;
    }
    if (o.stage === "delivered") {
      delivered++;
      if (Number.isFinite(o.created) && Number.isFinite(o.updated) && o.updated >= o.created) {
        hoursSum += (o.updated - o.created) / 3_600_000;
        hoursN++;
      }
    }
    if (o.stage === "returned") returned++;

    if (o.stage === "cancelled" || !Number.isFinite(o.created)) continue;
    const key = dayKey(o.created);
    const i = idx.get(key);
    if (i !== undefined) {
      daily[i].orders++;
      daily[i].revenue += o.total;
      periodOrders++;
      periodRevenue += o.total;
      payment[o.payment].count++;
      payment[o.payment].value += o.total;
      const c = courier[o.courier ?? "none"];
      c.count++;
      c.value += o.total;
    } else if (key >= prevFirstKey && key < firstKey) {
      previous.orders++;
      previous.revenue += o.total;
    }
  }

  for (const d of daily) d.revenue = round2(d.revenue);
  const roundCV = (cv: CountValue) => ({ count: cv.count, value: round2(cv.value) });
  const dr = delivered + returned;

  return {
    generatedAt: new Date(now).toISOString(),
    days,
    totalOrders: orders.length,
    stageCounts,
    daily,
    ordersToday: daily[daily.length - 1]?.orders ?? 0,
    ordersYesterday: daily[daily.length - 2]?.orders ?? 0,
    openOrders: open,
    periodOrders,
    periodRevenue: round2(periodRevenue),
    previous: { orders: previous.orders, revenue: round2(previous.revenue) },
    payment: { COD: roundCV(payment.COD), Prepaid: roundCV(payment.Prepaid) },
    courier: { postex: roundCV(courier.postex), mnp: roundCV(courier.mnp), none: roundCV(courier.none) },
    attention,
    deliveredRate: dr ? delivered / dr : null,
    returnRate: dr ? returned / dr : null,
    avgHoursToDeliver: hoursN ? Math.round((hoursSum / hoursN) * 10) / 10 : null,
    lastSync,
  };
}
