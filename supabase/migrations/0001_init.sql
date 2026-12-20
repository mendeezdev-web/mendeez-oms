create table if not exists orders (
  id text primary key,                 -- Shopify order number
  shopify_order_id text unique not null,
  stage text not null default 'pending',
  customer_name text not null default '',
  email text,
  phone text not null default '',
  address text not null default '',
  city text not null default '',
  items jsonb not null default '[]',
  discount numeric not null default 0,
  shipping numeric not null default 0,
  total numeric not null default 0,
  payment text not null default 'COD',
  cod_amount numeric not null default 0,
  comment text not null default '',
  courier text,
  tracking_number text,
  courier_status text,
  last_error text,
  gtech_order_id text,
  gtech_hold_created boolean not null default false,
  gtech_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_stage_idx on orders(stage);
create index if not exists orders_created_idx on orders(created_at desc);

create table if not exists order_events (
  id uuid primary key default gen_random_uuid(),
  order_id text not null references orders(id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null,
  message text not null,
  meta jsonb
);
create index if not exists order_events_order_idx on order_events(order_id, at desc);

create table if not exists system_logs (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  level text not null,
  source text not null,
  message text not null,
  meta jsonb
);
create index if not exists system_logs_at_idx on system_logs(at desc);

create table if not exists settings (
  key text primary key,                -- 'gtech_locations' | 'policy' | 'last_order_sync'
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists sync_runs (
  run_id text primary key,
  started_at timestamptz not null,
  finished_at timestamptz,
  status text not null,
  trigger text not null,
  updated int not null default 0,
  set_to_zero int not null default 0,
  unchanged int not null default 0,
  skipped int not null default 0,
  errors int not null default 0,
  total_variants int not null default 0,
  processed int not null default 0,
  message text,
  -- resumable work queue state
  cursor int not null default 0,
  plan jsonb,                          -- [{inventoryItemId, quantity}] computed once per run
  unmatched jsonb,                     -- GTECH barcodes with no Shopify match
  totals jsonb                         -- {shopifyUnits, gtechUnits}
);

-- Server-side only (service role key). Enable RLS with no policies so the anon key can never read these.
alter table orders enable row level security;
alter table order_events enable row level security;
alter table system_logs enable row level security;
alter table settings enable row level security;
alter table sync_runs enable row level security;
