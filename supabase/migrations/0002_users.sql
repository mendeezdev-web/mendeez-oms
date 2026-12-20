create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  username text unique not null,
  name text not null default '',
  role text not null default 'viewer',          -- admin | manager | order_desk | dispatcher | viewer
  password_hash text not null,                  -- pbkdf2$iterations$salt$hash (never plaintext)
  active boolean not null default true,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  created_at timestamptz not null default now()
);
alter table users enable row level security;    -- service role only
