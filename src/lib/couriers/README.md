# Couriers

`getCourier(id)` / `listCities(id)` from `src/lib/couriers`. Registry: `registry.ts`.

## Add a courier
1. Add the id to `CourierId` (+ label) in `src/lib/types.ts` and to `COURIERS` in `config.ts`.
2. Create `src/lib/couriers/<name>.ts` exporting a `CourierClient` (copy `mnp.ts`; keep an "API SPEC" block at the top).
3. Add one line to `registry.ts`. Add its env vars to `env.ts` (`REQUIRED`) / `.env.example` for mock-mode switching.

## Env vars
PostEx: `POSTEX_API_TOKEN`, `POSTEX_BASE_URL` (default `https://api.postex.pk/services/integration/api`), optional `POSTEX_PICKUP_ADDRESS_CODE`.
M&P: `MNP_USERNAME`, `MNP_PASSWORD`, `MNP_BASE_URL` (default `https://mnpcourier.com/mycodapi`).
Missing credentials (or `FORCE_MOCK=true`) => mock mode.

## Mock mode
Fake numbers `PX` + 10 digits / `MNP` + 9 digits, kept in memory on `globalThis`. `track()` goes booked -> in_transit (~1 min) -> delivered (~3 min); numbers ending in `7` end as `returned`. Cancel works until delivered/returned. Unknown numbers (e.g. after a dev restart) are adopted as freshly booked.

## Assumptions to verify against the real docs (all isolated in the "API SPEC" block of each file)
PostEx (auth header `token`):
- `GET /order/v1/get-operational-city` -> `{ dist: [{ operationalCityName, isDeliveryCity }] }` (cached 30 min in memory, stale copy served on failure)
- `POST /order/v3/create-order` body `cityName, customerName, customerPhone, deliveryAddress, invoiceDivision:1, invoicePayment (COD or "0"), items, orderDetail, orderRefNumber, orderType:"Normal", transactionNotes, weight` -> `{ statusCode:"200", dist:{ trackingNumber } }`
- `PUT /order/v1/cancel-order` body `{ trackingNumber }`
- `GET /order/v1/track-order/{tn}` -> `dist.transactionStatusHistory[{ transactionStatusMessage, transactionStatusMessageCode, modifiedDatetime }]`; code map in `STATUS_CODE_MAP` (0001 booked, 0003/0004/0008/0013 in transit, 0005 delivered, 0002/0006/0007 returned) with text fallback.

M&P (credentials sent in the JSON body, never in the URL):
- `POST /api/Booking/InsertData` (fields: consigneeName, consigneeAddress, consigneeMobNo, consigneeEmail, destinationCityName, pieces, weight, codAmount, custRefNo, productDetails, service="Overnight", fragile, remarks, insuranceValue) -> `[{ isSuccess, message, consignmentNumber | orderReferenceId }]`
- `POST /api/Booking/CancelBooking`, `POST /api/Tracking/Track_Booked_Orders` (paths and response shapes are guesses; parsers are tolerant).
- No city endpoint: static `mnp-cities.ts`; booking only checks city is non-empty. The UI dropdown uses PostEx's list.

## Behaviour
- `book()` validates (missing city / city not in PostEx list / phone not `03xxxxxxxxx` / address / name) before any network call, and sends PostEx the canonical city spelling.
- Errors read like `PostEx booking failed (HTTP 400): <courier message>`; failures are written via `logEvent`; secrets are never logged. Only read-only calls (city list, track) are retried.
- `findCityMatch(input, cities)` in `cities.ts` is the pure helper for pre-filling city from Shopify addresses.
