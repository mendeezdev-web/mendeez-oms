/** Shopify Admin GraphQL transport: auth, cost-based throttling, Retry-After, retry/backoff. fetch only. */
import { env, requireEnv } from "../env";
import { logEvent } from "../log";

export class ShopifyError extends Error {
  constructor(message: string, public status?: number, public details?: unknown) {
    super(message);
    this.name = "ShopifyError";
  }
}

export const apiVersion = () => env("SHOPIFY_API_VERSION") ?? "2025-01";
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Leaky-bucket state from the last response (per isolate). */
const bucket = { available: 1000, restoreRate: 50, at: 0 };

function estimatedAvailable(): number {
  if (!bucket.at) return bucket.available;
  const elapsed = (Date.now() - bucket.at) / 1000;
  return Math.min(1000, bucket.available + elapsed * bucket.restoreRate);
}

interface GqlResponse<T> {
  data?: T;
  errors?: { message: string; extensions?: { code?: string } }[];
  extensions?: { cost?: { requestedQueryCost?: number; actualQueryCost?: number; throttleStatus?: { maximumAvailable: number; currentlyAvailable: number; restoreRate: number } } };
}

export interface GqlOptions {
  /** Rough query cost hint used to pre-wait on a drained bucket (default 100). */
  costHint?: number;
  maxAttempts?: number;
}

/**
 * Run a GraphQL operation. Throws ShopifyError on transport errors / top-level GraphQL errors after retries.
 * NOTE: mutation `userErrors` are NOT thrown here; callers must inspect them.
 */
export async function gql<T = any>(query: string, variables: Record<string, unknown> = {}, opts: GqlOptions = {}): Promise<T> {
  const domain = requireEnv("SHOPIFY_STORE_DOMAIN").replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const token = requireEnv("SHOPIFY_ADMIN_TOKEN");
  const url = `https://${domain}/admin/api/${apiVersion()}/graphql.json`;
  const maxAttempts = opts.maxAttempts ?? 6;
  const costHint = opts.costHint ?? 100;
  let lastErr: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    // proactive throttle: wait until the bucket should hold enough points
    const avail = estimatedAvailable();
    if (avail < costHint) await sleep(Math.min(10_000, Math.ceil(((costHint - avail) / bucket.restoreRate) * 1000)));

    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token, Accept: "application/json" },
        body: JSON.stringify({ query, variables }),
      });
    } catch (e) {
      lastErr = new ShopifyError(`Shopify network error: ${e instanceof Error ? e.message : String(e)}`);
      if (attempt < maxAttempts) {
        await sleep(backoff(attempt));
        continue;
      }
      break;
    }

    if (res.status === 429 || res.status >= 500) {
      const retryAfter = Number(res.headers.get("Retry-After"));
      const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : backoff(attempt);
      lastErr = new ShopifyError(`Shopify HTTP ${res.status}`, res.status);
      if (res.status === 429) {
        bucket.available = 0;
        bucket.at = Date.now();
      }
      if (attempt < maxAttempts) {
        await sleep(Math.min(wait, 20_000));
        continue;
      }
      break;
    }

    const text = await res.text();
    let body: GqlResponse<T>;
    try {
      body = JSON.parse(text);
    } catch {
      throw new ShopifyError(`Shopify returned non-JSON (HTTP ${res.status}): ${text.slice(0, 200)}`, res.status);
    }
    if (!res.ok && !body.errors) throw new ShopifyError(`Shopify HTTP ${res.status}: ${text.slice(0, 300)}`, res.status, body);

    const ts = body.extensions?.cost?.throttleStatus;
    if (ts) {
      bucket.available = ts.currentlyAvailable;
      bucket.restoreRate = ts.restoreRate || 50;
      bucket.at = Date.now();
    }

    if (body.errors?.length) {
      const throttled = body.errors.some((e) => e.extensions?.code === "THROTTLED");
      if (throttled) {
        lastErr = new ShopifyError("Shopify GraphQL THROTTLED", 200, body.errors);
        if (attempt < maxAttempts) {
          const need = body.extensions?.cost?.requestedQueryCost ?? costHint;
          const have = ts?.currentlyAvailable ?? 0;
          const rate = ts?.restoreRate || bucket.restoreRate;
          await sleep(Math.max(1000, Math.ceil(((need - have) / rate) * 1000) + 250));
          continue;
        }
        break;
      }
      // transient internal error codes are worth a retry
      if (body.errors.some((e) => e.extensions?.code === "INTERNAL_SERVER_ERROR") && attempt < maxAttempts) {
        lastErr = new ShopifyError("Shopify internal error", 200, body.errors);
        await sleep(backoff(attempt));
        continue;
      }
      throw new ShopifyError(`Shopify GraphQL error: ${body.errors.map((e) => e.message).join("; ")}`, res.status, body.errors);
    }
    if (!body.data) throw new ShopifyError("Shopify GraphQL returned no data", res.status, body);
    return body.data;
  }

  const err = lastErr instanceof Error ? lastErr : new ShopifyError("Shopify request failed");
  await logEvent("error", "shopify", `Request failed after ${maxAttempts} attempts: ${err.message}`);
  throw err;
}

function backoff(attempt: number) {
  return Math.min(15_000, 500 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 250);
}

/** Throw a readable error from a mutation's userErrors array. */
export function throwUserErrors(op: string, errors: { field?: string[] | null; message: string }[] | null | undefined) {
  if (errors && errors.length) throw new ShopifyError(`${op}: ${errors.map((e) => e.message).join("; ")}`, 200, errors);
}

export { sleep };
