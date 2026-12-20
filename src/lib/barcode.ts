/**
 * Barcode matching shared by OMS and inventory sync.
 * Numeric barcodes -> 7 digits, zero-padded (212 => 0000212).
 * Barcodes containing letters -> compared as-is, case-insensitive.
 */
export function normalizeBarcode(raw: string | number | null | undefined): string {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  if (/^\d+$/.test(s)) return s.replace(/^0+/, "").padStart(7, "0");
  return s.toLowerCase();
}
