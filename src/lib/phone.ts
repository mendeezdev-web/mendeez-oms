/** Convert Pakistani phone numbers to 03xxxxxxxxx. Returns '' when it cannot be normalised. */
export function normalizePhone(raw: string | null | undefined): string {
  let d = String(raw ?? "").replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  if (d.startsWith("0092")) d = d.slice(4);
  else if (d.startsWith("92")) d = d.slice(2);
  d = d.replace(/^0+/, "");
  if (/^3\d{9}$/.test(d)) return "0" + d;
  return "";
}
export function isValidPhone(p: string): boolean {
  return /^03\d{9}$/.test(p);
}
