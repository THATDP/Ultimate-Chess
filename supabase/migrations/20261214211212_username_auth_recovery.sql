-- Username/password auth support: private, short-lived rate-limit counters and
-- hashed one-time recovery codes. This migration is additive and preserves all data.

create table public.auth_rate_limits (
  key_hash text primary key check (key_hash ~ '^[0-9a-f]{64}$'),
  window_started_at bigint not null,
  attempts integer not null check (attempts >= 1),
  updated_at bigint not null
);
create index auth_rate_limits_updated_at_idx on public.auth_rate_limits (updated_at);
alter table public.auth_rate_limits enable row level security;
revoke all on public.auth_rate_limits from public, anon, authenticated;
grant all on public.auth_rate_limits to service_role;

create or replace function public.consume_auth_rate_limit(
  p_key_hash text,
  p_max_attempts integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_ms bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  current_attempts integer;
begin
  if p_key_hash !~ '^[0-9a-f]{64}$'
     or p_max_attempts < 1 or p_max_attempts > 1000
     or p_window_seconds < 1 or p_window_seconds > 86400 then
    return false;
  end if;

  insert into public.auth_rate_limits as current_bucket (key_hash, window_started_at, attempts, updated_at)
  values (p_key_hash, current_ms, 1, current_ms)
  on conflict (key_hash) do update set
    window_started_at = case
      when current_bucket.window_started_at + (p_window_seconds::bigint * 1000) <= current_ms
        then current_ms
      else current_bucket.window_started_at
    end,
    attempts = case
      when current_bucket.window_started_at + (p_window_seconds::bigint * 1000) <= current_ms
        then 1
      else current_bucket.attempts + 1
    end,
    updated_at = current_ms
  returning attempts into current_attempts;

  -- Retain only a week of hashed counters; no raw usernames or IP addresses are stored.
  delete from public.auth_rate_limits where updated_at < current_ms - 604800000;

  return current_attempts <= p_max_attempts;
end;
$$;
revoke all on function public.consume_auth_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_auth_rate_limit(text, integer, integer) to service_role;

create table public.auth_recovery_codes (
  auth_user_id uuid not null references auth.users(id) on delete cascade,
  code_hash text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  code_salt text not null check (code_salt ~ '^[0-9a-f]{32}$'),
  created_at bigint not null,
  consumed_at bigint,
  primary key (auth_user_id, code_hash)
);
create index auth_recovery_codes_active_idx
  on public.auth_recovery_codes (auth_user_id)
  where consumed_at is null;
alter table public.auth_recovery_codes enable row level security;
revoke all on public.auth_recovery_codes from public, anon, authenticated;
grant all on public.auth_recovery_codes to service_role;
