/** Static business configuration. Edit here (or via the Settings page, which overrides locations at runtime). */
import type { CourierId } from "./types";

export interface GtechLocation {
  name: string;
  code: string;
  active: boolean;
}

/** Default GTECH locations. The Settings page stores an editable copy in the `settings` table (key: gtech_locations). */
export const DEFAULT_LOCATIONS: GtechLocation[] = [
  { name: "DHA Cricket Stadium", code: "00100010001", active: true },
  { name: "The Warehouse (Badar)", code: "00100010002", active: true },
  { name: "Ocean Mall", code: "00100010003", active: true },
  { name: "Mendeez Atrium Mall", code: "00100010004", active: true },
  { name: "Tariq Road", code: "00100010008", active: true },
  { name: "Lucky One Mall", code: "00100010009", active: true },
  { name: "Square One Mall", code: "00100010017", active: true },
  { name: "E-Commerce", code: "00100010019", active: true },
  { name: "Mendeez Dolmen Mall T.Road", code: "00100010023", active: true },
  { name: "Factory", code: "00100020001", active: true },
];

export const ECOMMERCE_LOCATION_CODE = "00100010019";
export const DEFAULT_PARCEL_WEIGHT_KG = 0.5;
export const SYNC_BUFFER_UNITS = 1;
export const COURIERS: CourierId[] = ["postex", "mnp"];

/**
 * Defaults for the three open questions in the requirements doc. All are runtime-editable in Settings
 * (settings table key: policy) so the business can flip them without a deploy.
 */
export interface Policy {
  /** true: each order needs an explicit Approve click in the Approval tab. false: bulk-only holding area (same UI, same action). */
  approvalPerOrder: boolean;
  /** 'all' = sum stock of every active location; 'ecommerce' = E-Commerce location only */
  stockCheckScope: "all" | "ecommerce";
  /** When to call GTECH "complete order" (the step that deducts stock) */
  gtechCompleteAt: "dispatch" | "delivery";
}
export const DEFAULT_POLICY: Policy = {
  approvalPerOrder: true,
  stockCheckScope: "all",
  gtechCompleteAt: "delivery",
};
