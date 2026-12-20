/** Pure city helpers (safe for client and server). */

export function normalizeCityKey(s: string): string {
  return String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Case/whitespace-insensitive exact match. Returns the canonical spelling from `cities`, or null. */
export function findCityMatch(input: string, cities: string[]): string | null {
  const key = normalizeCityKey(input);
  if (!key) return null;
  for (const c of cities) if (normalizeCityKey(c) === key) return c;
  return null;
}
