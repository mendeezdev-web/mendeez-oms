import type { GtechLocation } from "@/lib/config";

/** Returns an error message, or the cleaned list. */
export function validateLocations(input: unknown): string | GtechLocation[] {
  if (!Array.isArray(input)) return "locations must be an array";
  if (input.length === 0) return "At least one location is required";
  const out: GtechLocation[] = [];
  const seen = new Set<string>();
  for (const [i, raw] of input.entries()) {
    const row = i + 1;
    const name = typeof raw?.name === "string" ? raw.name.trim() : "";
    const code = typeof raw?.code === "string" ? raw.code.trim() : "";
    if (!name) return `Row ${row}: name is required`;
    if (!/^\d{11}$/.test(code)) return `Row ${row} (${name}): code must be exactly 11 digits (got "${code}")`;
    if (seen.has(code)) return `Row ${row} (${name}): duplicate code ${code}`;
    seen.add(code);
    out.push({ name, code, active: raw?.active !== false });
  }
  if (!out.some((l) => l.active)) return "At least one location must be active (the sync sums all active locations)";
  return out;
}
