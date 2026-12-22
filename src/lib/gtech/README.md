# GTECH client

**Stock is verified** (below). The **order** endpoints are still assumed until GTECH's order API docs arrive.

## Stock (verified, via the Mendeez Cloudflare relay)
`GET {GTECH_STOCK_BASE_URL}/gtech-balance?api=<GTECH_API_KEY>&Location=<code>` (capital `L`, one location per call, no paging, allow 60 s; calls took 9-21 s).
Response: a plain list `[{"barcode":"0000182","location":"00100010019","balanceQty":1.00}]`. `balanceQty` is available stock with holds already subtracted and **can be negative**. Barcodes stay text (leading zeros). The key is in the address, so it is redacted from every error and log message. The relay is a Cloudflare Worker, not GTECH's own server: if it changes, stock stops.

# Assumed order API (to be replaced when the real docs arrive)

Everything below about orders is a guess, isolated at the top of `http.ts`
(`ENDPOINTS`, `authHeaders`, `buildCreateOrderBody`, `buildCourierBody`,
`buildStatusBody`, `parseOrderId`). `index.ts` and the OMS never need to change.

## Config (env)
| Var | Meaning |
|---|---|
| `GTECH_STOCK_BASE_URL` | the relay's base address, used for stock |
| `GTECH_BASE_URL` | GTECH's own base address, used for order calls (no trailing slash needed) |
| `GTECH_API_KEY` | sent as `Authorization: Bearer <key>` by default |
| `GTECH_AUTH_HEADER` (optional) | different header name, e.g. `X-API-Key` (then no scheme is added) |
| `GTECH_AUTH_SCHEME` (optional) | e.g. `Token`, or empty string for a raw key |

## Assumed endpoints
| Purpose | Request | Response |
|---|---|---|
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
