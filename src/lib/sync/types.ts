/** Client-safe types for the inventory sync API (no server imports here). */
import type { SyncSummary } from "@/lib/types";

export type SyncPhase = "plan" | "apply" | "done";

/** SyncSummary plus a few fields the UI needs. */
export interface SyncRunView extends SyncSummary {
  phase: SyncPhase;
  /** Number of variants whose quantity must change (known after the plan phase). */
  plannedChanges: number;
  /** Position in the plan (apply phase). */
  cursor: number;
  /** Set when the run aborted because GTECH locations failed to load. */
  failedLocations?: string[];
  /** First few Shopify write errors. */
  errorSamples?: string[];
}

export interface RunProgress {
  summary: SyncRunView;
  done: boolean;
  /** Another invocation is currently working on this run; retry shortly. */
  busy?: boolean;
  /** Present for dry runs only. */
  dryRun?: DryRunResult;
}

export interface SyncStatusResponse {
  latest: SyncRunView | null;
  runs: SyncRunView[];
}

export interface DryRunChange {
  barcode: string;
  sku?: string;
  product: string;
  current: number;
  target: number;
  /** Sum of GTECH stock over all active locations (before buffer). */
  gtechTotal: number;
  /** GTECH stock per location (non-zero only). */
  perLocation: Record<string, number>;
  matched: boolean;
}

export interface DryRunResult {
  generatedAt: string;
  totalVariants: number;
  /** Variants whose target is > 0 and differs from current. */
  toUpdate: number;
  /** Variants that would be set to 0. */
  toZero: number;
  unchanged: number;
  /** GTECH barcodes with no Shopify variant. */
  skipped: number;
  /** Shopify variants with an empty barcode (set to 0). */
  noBarcode: number;
  shopifyUnits: number;
  gtechUnits: number;
  targetUnits: number;
  bufferUnits: number;
  locationsUsed: number;
  /** Largest changes first, max 200. */
  sample: DryRunChange[];
  sampleLimit: number;
}

export interface UnmatchedItem {
  barcode: string;
  quantity: number;
}
export interface UnmatchedReport {
  runId: string | null;
  at: string | null;
  items: UnmatchedItem[];
}

export interface LocationTotal {
  code: string;
  name: string;
  units: number;
  barcodes: number;
}
export interface TotalsReport {
  runId: string | null;
  at: string | null;
  shopifyUnits: number;
  gtechUnits: number;
  /** What Shopify will show once the sync is applied (GTECH − buffer per variant, 0 for unmatched). */
  targetUnits: number;
  /** shopifyUnits − gtechUnits */
  difference: number;
  locations: LocationTotal[];
}

export interface ProductLocationStock {
  code: string;
  name: string;
  quantity: number | null;
  error?: string;
}
export interface ProductCheck {
  barcode: string;
  normalized: string;
  locations: ProductLocationStock[];
  /** Sum over locations that loaded successfully. */
  gtechTotal: number;
  /** true only if every active location loaded. */
  complete: boolean;
  shopify: { found: boolean; productTitle?: string; variantId?: string; sku?: string; currentQty?: number; error?: string };
  bufferUnits: number;
  /** null when it cannot be computed (a location failed, or no Shopify variant). */
  targetQty: number | null;
  note?: string;
}
