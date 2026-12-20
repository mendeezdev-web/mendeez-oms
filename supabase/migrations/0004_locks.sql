-- Short-lived locks (one row per key) so two requests can't run the same critical action at once.
create table if not exists locks (
  key text primary key,
  expires_at timestamptz not null
);
alter table locks enable row level security;
