/**
 * Tunables for the resumable inventory sync. A full sync can be 13,000+ updates, so each request does a bounded slice
 * (time budget below must stay under the route's `maxDuration`) and the next cron tick or UI loop resumes where it stopped.
 */

/** Items per Shopify inventory call (setInventoryQuantities batches internally at <=100/request). */
export const SHOPIFY_BATCH_SIZE = 100;
/** Max Shopify batch calls in ONE slice (one API invocation). 12 batches = 1,200 updates. */
export const MAX_BATCHES_PER_SLICE = 12;
/** Stop starting new batches in a slice after this much wall time. */
export const SLICE_TIME_BUDGET_MS = 25_000;
/** Abort a run when this many batches in a row fail completely (Shopify unreachable / auth broken). */
export const MAX_CONSECUTIVE_BATCH_FAILURES = 3;
/**
 * GTECH locations loaded at once. MUST stay 1: the stock relay times out (HTTP 504) when several locations are requested together;
 * one at a time all 10 load (about 10-16 s each, ~2 minutes in total).
 */
export const GTECH_LOCATION_CONCURRENCY = 1;
/** A 'running' run with no progress for this long is considered abandoned. */
export const STALE_RUN_MS = 20 * 60_000;
/** While one invocation works on a run, others back off for this long (the commit is also compare-and-set). */
export const LEASE_MS = 90_000;
/** Sample size for the dry-run preview. */
export const DRY_RUN_SAMPLE = 200;
/** Cron route: max slices (the plan counts as one) per call and total wall budget. The next 15-min tick resumes. */
export const CRON_MAX_SLICES = 8;
export const CRON_TIME_BUDGET_MS = 4 * 60_000;
/** Max runs kept in the list endpoint. */
export const RUN_LIST_LIMIT = 20;
