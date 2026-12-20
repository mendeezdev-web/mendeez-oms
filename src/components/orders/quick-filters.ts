/** Quick-filter chips shown above the orders table. Keys match the `filter` query param of GET /api/orders. */
export const QUICK_FILTERS = [
  { key: "no_city", label: "No city" },
  { key: "cod", label: "COD" },
  { key: "prepaid", label: "Prepaid" },
  { key: "has_error", label: "Has error" },
  { key: "high_value", label: "High value", hint: "Total ≥ Rs 10,000" },
  { key: "out_of_stock", label: "Out of stock items" },
] as const;

export type QuickFilterKey = (typeof QUICK_FILTERS)[number]["key"];

const KEYS = QUICK_FILTERS.map((f) => f.key) as readonly string[];

/** COD and Prepaid exclude each other. */
export const EXCLUSIVE: Partial<Record<QuickFilterKey, QuickFilterKey>> = { cod: "prepaid", prepaid: "cod" };

export function parseFilters(param: string | null): QuickFilterKey[] {
  if (!param) return [];
  const out: QuickFilterKey[] = [];
  for (const k of param.split(",")) {
    if (KEYS.includes(k) && !out.includes(k as QuickFilterKey)) out.push(k as QuickFilterKey);
  }
  return out;
}
