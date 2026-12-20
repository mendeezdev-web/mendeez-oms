-- Sessions: bumping this number signs the user out everywhere (password change/reset).
alter table users add column if not exists session_version int not null default 0;

-- Failed sign-ins (also password-change tries, key 'pw:<username>'). The limit applies per (account, network), so an outsider can't lock a real person out from anywhere else.
-- `ip` is '' when the host gives no trustworthy client address.
create table if not exists login_failures (
  id uuid primary key default gen_random_uuid(),
  username text not null,
  ip text not null,
  at timestamptz not null default now()
);
create index if not exists login_failures_user_idx on login_failures(username, at desc);
alter table login_failures enable row level security;
