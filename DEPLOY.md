# Deploying Mendeez OMS (Next.js + Supabase)

A standard Next.js 16 app with Supabase (Postgres + Realtime) as the database. Host it anywhere that runs Next.js with long-lived
Node serverless functions or a Node server: **Vercel** (simplest), Railway, Render, Fly.io, or your own VPS (`npm run build && npm start`).
**All credentials stay server-side** (hosting environment variables). Nothing secret is bundled into front-end code; the
Settings → Integrations page only shows *whether* a variable is set.

> In production the app **never falls back to demo data**. If a variable is missing you get a clear error (and a red row in
> Settings → Integrations) instead of fake orders. Demo mode exists only in local development, or when `FORCE_MOCK=true`.

## 0. You need
- Node 20+ locally; a Supabase project; a Next.js host (e.g. a Vercel account).
- Shopify custom-app Admin API token, scopes: `read_orders, write_orders, read_products, read_inventory, write_inventory, read_locations` (+ `write_order_edits` for editing orders).
- GTECH, PostEx and M&P API credentials (and their API docs — the clients' endpoint blocks are marked for adjustment).

## 1. Supabase
1. Create a project. Copy the **Project URL** and the **service_role** key (Settings → API). The service-role key is server-only: never expose it in a `NEXT_PUBLIC_*` variable.
2. Run the migrations in order (SQL editor, or `npx supabase link --project-ref <ref> && npx supabase db push`):
   - `supabase/migrations/0001_init.sql` — orders, events, logs, settings, sync runs
   - `supabase/migrations/0002_users.sql` — sign-in accounts
   - `supabase/migrations/0003_realtime.sql` — turns on live updates for orders, events, sync runs and logs
   - `supabase/migrations/0004_locks.sql` — short-lived locks that stop double bookings, double dispatches and duplicate sync runs
   - `supabase/migrations/0005_security.sql` — session versions (password changes sign a user out everywhere) and per-network failed-login tracking
3. RLS is enabled with no policies: the public anon key can read nothing. Only the server (service-role key) touches the data; the browser gets live updates through the app's own authenticated `/api/live` stream.

## 2. Environment variables
Set these in your host (Vercel: Project → Settings → Environment Variables). See `.env.example` for the full list.

| Variable | Purpose |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | database + realtime |
| `SESSION_SECRET` | signs login cookies — a long random string (`openssl rand -base64 48`) |
| `AUTH_SEED_USERS` | first start only — JSON `[{"u":"admin","r":"admin","p":"<strong password>","n":"Admin"}, …]`; accounts are created on the first request while the `users` table is empty. **Delete the variable afterwards** and manage people on the Users page |
| `SHOPIFY_STORE_DOMAIN`, `SHOPIFY_ADMIN_TOKEN`, `SHOPIFY_WEBHOOK_SECRET`, `SHOPIFY_LOCATION_ID` | Shopify |
| `GTECH_BASE_URL`, `GTECH_API_KEY` | GTECH |
| `POSTEX_API_TOKEN` · `MNP_USERNAME`, `MNP_PASSWORD` | couriers |
| `CRON_SECRET` | protects `/api/cron/*` (any long random string) |
| `CLIENT_IP_HEADER` | name of the header your host sets itself with the real client address (Vercel is detected automatically). Used for the per-network sign-in limit. Only set a header your platform overwrites on every request; a header a client can set lets attackers dodge the limit. Empty = per-network limits are off |

Optional: `SHOPIFY_API_VERSION`, `POSTEX_BASE_URL`, `POSTEX_PICKUP_ADDRESS_CODE`, `MNP_BASE_URL`.

## 3. Deploy
- **Vercel:** import the repo, add the variables, deploy. Functions that run long (`/api/cron/sync-inventory`, `/api/live`) declare `maxDuration` up to 300 s — that needs a plan that allows it (Vercel Pro; on Hobby lower the values or run on another host).
- **Any Node host:** `npm ci && npm run build && npm start` behind HTTPS, with the variables set.

Then sign in with a seeded account, open **Settings → Integrations** and confirm every row says *Live*.

## 4. Shopify webhook
Shopify admin → Settings → Notifications → Webhooks → **Order creation**, format JSON, URL `https://<your-domain>/api/webhooks/shopify`.
Use the webhook signing secret as `SHOPIFY_WEBHOOK_SECRET`. Requests with a bad signature get 401. The 5-minute backup sync catches anything missed.

## 5. Schedules (Supabase pg_cron)
The inventory sync (every 15 min) and the backup order sync (every 5 min) are scheduled **inside Supabase**, so they work on any host:
1. Dashboard → Database → Extensions → enable **pg_cron** and **pg_net**.
2. Copy `supabase/cron.sql.template`, replace `APP_URL` and `CRON_SECRET`, run it in the SQL editor (keep the filled-in copy out of git).

Both endpoints require `Authorization: Bearer <CRON_SECRET>`. A large sync is split into resumable slices; an unfinished run continues on the next tick.
You can also run it on demand from **Inventory Sync → Run sync now**.

## 6. Sign-in and roles
Username + password, 8-hour signed cookie, PBKDF2 password hashes, the 6th wrong password from one network is refused for 15 minutes (that network only, so an outsider can't lock a real user out). If an account is guessed from many networks at once (30+ failures in 15 minutes) every attempt is slowed down and a warning is logged, but the right password still works. Changing your password also allows only 5 wrong current-password tries per 15 minutes. Signing out, changing or resetting a password ends the user's sessions in every browser. For heavy attack traffic also put a rate limit or WAF in front of `/api/auth/login`.
Roles: **admin, manager, order_desk, dispatcher, viewer** (see the *Roles & permissions* tab on the Users page). `/api/webhooks/*` and `/api/cron/*` sit outside the login; they are protected by the Shopify signature and `CRON_SECRET`.

## 7. Post-deploy checklist
- [ ] Settings → Integrations: all *Live*.
- [ ] Place a test Shopify order → appears in Orders within a minute (and live, without refreshing).
- [ ] Inventory Sync → **Preview changes (dry run)** before the first real run; check the numbers against GTECH.
- [ ] Remove `AUTH_SEED_USERS`; change the seeded passwords; add real users.
- [ ] Add a second admin so you can't lock yourself out.
