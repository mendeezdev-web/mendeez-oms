# Mendeez OMS

Order management + inventory sync for Mendeez. Every Shopify order is taken from placement to delivery (stock check → courier booking → dispatch → tracking), and Shopify stock is kept equal to GTECH stock every 15 minutes.

Stack: Next.js 16 (App Router, TypeScript), Tailwind 4, shadcn/ui (on `@base-ui/react`), Supabase (Postgres + Realtime). Live updates: pages refresh the moment data changes (`/api/live`, server-sent events fed by Supabase Realtime).

## Run it locally
Copy `.env.example` to `.env.local` and fill it in (Supabase is required; there is no demo or in-memory mode), run the SQL in `supabase/migrations/`, then:
```bash
npm install
npm run dev        # http://localhost:3000
```
Settings → Integrations shows which services have their credentials set. A service with missing credentials fails with a clear error.

Useful pages: `/orders`, `/inventory-sync`, `/logs`, `/settings`, and the chrome-free slip view `/print/slips?ids=1001,1002` (add `&auto=1` to open the print dialog automatically).

Scripts: `npm run dev | build | start | lint` (deployment: see [DEPLOY.md](DEPLOY.md)).

## Architecture
```
Shopify ──webhook orders/create──▶ /api/webhooks/shopify ─┐
Shopify ◀─ backup sync (5 min, Supabase pg_cron) ─ /api/cron/orders-sync ┤
                                                            ▼
                         orders / order_events / system_logs / settings / sync_runs  (Supabase)
                                                            ▲
UI (src/app/*, client components) ──▶ /api/* route handlers ┘──▶ lib/shopify · lib/gtech · lib/couriers/*
```

**Order stages** (each is a tab; `src/lib/types.ts`): Pending → (Approve: GTECH stock check) → Confirmed *or* Inv Issue → Courier Booking → Approval → Dispatched → Pending Shipment → Delivered / Return Delivered; Cancelled from any non-final stage (also cancels the courier booking and the GTECH order). The GTECH stock hold is created at dispatch.

**Modules** (`src/lib`):
| Module | Purpose |
|---|---|
| `types.ts`, `contracts.ts`, `config.ts` | Shared types, the Shopify/GTECH/courier interfaces, static config (default locations, parcel weight, default policy) |
| `env.ts`, `store.ts` | Env access; table store over Supabase |
| `shopify/`, `gtech/`, `couriers/` | External clients (real APIs only) |
| `oms/` | Order intake, stock check, actions/state machine, tracking |
| `sync/` | Inventory sync engine: resumable, chunked runs, dry run, reports |
| `slips/` | Dispatch-slip helpers (vector barcode/QR generation, row mapping) |
| `settings.ts`, `log.ts`, `api.ts` | Settings in DB, persistent logs (Logs page), route helpers |

**Dispatch slip**: 6.9 in × 3.6 in (`@page` CSS), one slip per page, Mendeez wordmark only, Code128 + QR for the tracking number and for the order number, all generated at runtime as inline SVG (`bwip-js`, `qrcode`) — no CDN, web fonts or images, so it works on a network that blocks outside hosts. Orders with no tracking number print a clear NOT BOOKED marker.

**Runtime settings** (Settings page, stored in the `settings` table, no deploy needed): GTECH locations and the order policy (approval per order / stock-check scope / when GTECH "complete order" is called).

## Environment variables
Set as environment variables on your host in production (see DEPLOY.md), or in `.env.local` for local dev. A service with missing variables errors clearly; there is no fake-data fallback.

| Variable | Service | Required for live | Notes |
|---|---|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Supabase | yes | Server only |
| `SHOPIFY_STORE_DOMAIN`, `SHOPIFY_ADMIN_TOKEN`, `SHOPIFY_WEBHOOK_SECRET`, `SHOPIFY_LOCATION_ID` | Shopify | yes | `SHOPIFY_API_VERSION` optional |
| `GTECH_BASE_URL`, `GTECH_API_KEY` | GTECH | yes | |
| `POSTEX_API_TOKEN` | PostEx | yes | `POSTEX_BASE_URL`, `POSTEX_PICKUP_ADDRESS_CODE` optional |
| `MNP_USERNAME`, `MNP_PASSWORD` | M&P | yes | `MNP_BASE_URL` optional |
| `CRON_SECRET` | cron | yes (prod) | Bearer token required by `/api/cron/*` |
| `CLIENT_IP_HEADER` | auth | no | Host-set header with the real client address, for the per-network sign-in limit |

Credentials never reach the browser: they are only read in server route handlers.

## How to add a courier
1. Add the id to `CourierId` and `COURIER_LABELS` in `src/lib/types.ts`, and to `COURIERS` in `src/lib/config.ts`.
2. Create `src/lib/couriers/<name>.ts` exporting a `CourierClient` (book / cancel / track / listCities) — copy `mnp.ts`.
3. Register it with one line in `src/lib/couriers/registry.ts`.
4. Add its credential names to `REQUIRED` in `src/lib/env.ts` (so the missing-credentials check covers it) and to `.env.example`; mirror the names in `src/app/api/settings/status/route.ts` so it shows on the Integrations tab.
More detail: `src/lib/couriers/README.md`.

## How to update GTECH locations
Open **Settings → GTECH Locations**: edit names/codes, untick *Active* for a closed outlet, *Add location* for a new one, then *Save*. Codes must be unique 11-digit numbers. The inventory sync sums stock across all **active** locations; the **E-Commerce** location (`00100010019`) is where online orders are held in GTECH. (Defaults for a fresh database live in `src/lib/config.ts` → `DEFAULT_LOCATIONS`.)

## Deploying
See [DEPLOY.md](DEPLOY.md): Supabase migrations, environment variables, Shopify webhook registration, pg_cron schedules.
