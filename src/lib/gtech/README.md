# GTECH client — assumed API (to be replaced when the real docs arrive)

GTECH's API documentation has **not** been provided. Everything below is a guess, isolated at the top of `http.ts`
(`ENDPOINTS`, `authHeaders`, `buildStockQuery`, `parseStockPage`, `buildCreateOrderBody`, `buildCourierBody`,
`buildStatusBody`, `parseOrderId`). `index.ts` and the OMS never need to change.

## Config (env)
| Var | Meaning |
|---|---|
| `GTECH_BASE_URL` | e.g. `https://gtech.example.com` (no trailing slash needed) |
| `GTECH_API_KEY` | sent as `Authorization: Bearer <key>` by default |
| `GTECH_AUTH_HEADER` (optional) | different header name, e.g. `X-API-Key` (then no scheme is added) |
| `GTECH_AUTH_SCHEME` (optional) | e.g. `Token`, or empty string for a raw key |
| `GTECH_MOCK_FAIL_LOCATION` (mock only) | location code whose stock call should fail — to demo the "sync must stop" rule |

Mock mode (missing creds or `FORCE_MOCK=true`) uses `mock-data.ts`; no network.

## Assumed endpoints
| Purpose | Request | Response |
|---|---|---|
| Stock for one location | `GET /api/stock?location=<code>&page=<n>&pageSize=500` | `[{barcode, quantity}]` or `{data\|items\|results\|rows\|stock: [...]}`; field aliases accepted: `barcode/Barcode/itemBarcode/item_barcode`, `quantity/qty/stock/available/balance`. Paging stops on `totalPages`, `hasMore`, or a short/empty page. Same page returned twice ⇒ error. |
| Create order (+ hold) | `POST /api/orders` | JSON containing the order id (`id/orderId/order_id/data.id`) |
| Attach courier | `PATCH /api/orders/{id}/courier` body `{courier, trackingNumber}` | any 2xx |
| Update status | `PATCH /api/orders/{id}/status` body `{status}` (`cancelled\|dispatched\|delivered\|returned`) | any 2xx |
| Complete order (deducts stock) | `POST /api/orders/{id}/complete` | any 2xx |

Create-order body: `{ locationCode: "00100010019", reference: <Shopify order no>, orderDate, hold: true, customer{name,phone,email,address,city}, payment{method: "COD"|"Prepaid", codAmount}, items[{barcode, quantity, price}], discount, shipping, total, courier{name,trackingNumber}|null, notes }`.

## Behaviour guarantees
- `getLocationStock` throws on any non-2xx, timeout (25 s), non-JSON or malformed rows; the message always contains the location code. Transient failures (network, timeout, 429, 5xx) are retried 3× with exponential backoff before throwing. It never returns an empty list on error.
- Non-idempotent POSTs (`createOrder`, `completeOrder`) only retry on 429/503. `createOrder` returns the existing id when `order.gtechOrderId` is already set.
- Every failure is logged via `logEvent("error", "gtech", …)`.
- Raw GTECH barcodes are returned untouched; callers must use `normalizeBarcode` to match with Shopify and sum duplicates.
