-- Ultimate Chess Supabase core schema.
-- Additive only: creates application objects and never drops or rewrites user data.

create table public.players (
  id serial primary key,
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  name text not null unique,
  guest boolean not null default false,
  elo integer not null default 1200,
  wins integer not null default 0,
  losses integer not null default 0,
  draws integer not null default 0,
  xp integer not null default 0,
  last_seen bigint not null default 0,
  created_at bigint not null
);
create unique index players_name_lower_unique on public.players (lower(name));
create index players_last_seen_idx on public.players (last_seen desc);
create index players_elo_idx on public.players (elo desc);

create table public.games (
  id serial primary key,
  code text not null unique,
  variant text not null,
  white_id integer,
  black_id integer,
  invitee_id integer,
  creator_id integer not null,
  start_fen text not null,
  fen text not null,
  moves jsonb not null default '[]'::jsonb,
  status text not null default 'waiting',
  result text not null default '*',
  reason text not null default '',
  time_base integer not null default 0,
  inc integer not null default 0,
  white_ms integer not null default 0,
  black_ms integer not null default 0,
  last_move_at bigint not null default 0,
  draw_offer text,
  is_public boolean not null default true,
  rated boolean not null default false,
  tournament_id integer,
  created_at bigint not null
);
create index games_status_public_id_idx on public.games (status, is_public, id desc);
create index games_participants_idx on public.games (white_id, black_id, creator_id);
create index games_invitee_status_idx on public.games (invitee_id, status, id desc);
create index games_tournament_idx on public.games (tournament_id);

create table public.viewers (
  code text not null,
  vkey text not null,
  ts bigint not null,
  primary key (code, vkey)
);
create index viewers_code_ts_idx on public.viewers (code, ts desc);

create table public.chat (
  id serial primary key,
  scope text not null,
  player_id integer not null,
  name text not null,
  text text not null,
  created_at bigint not null
);
create index chat_scope_id_idx on public.chat (scope, id desc);

create table public.friends (
  id serial primary key,
  from_id integer not null,
  to_id integer not null,
  status text not null default 'pending',
  constraint friends_pair unique (from_id, to_id)
);
create index friends_to_status_idx on public.friends (to_id, status);

create table public.tournaments (
  id serial primary key,
  name text not null,
  format text not null,
  variant text not null default 'standard',
  time_base integer not null default 300000,
  inc integer not null default 0,
  status text not null default 'open',
  creator_id integer not null,
  round integer not null default 0,
  max_rounds integer not null default 0,
  winner_id integer,
  season integer not null default 1,
  created_at bigint not null
);
create index tournaments_id_idx on public.tournaments (id desc);

create table public.tournament_players (
  id serial primary key,
  tid integer not null,
  player_id integer not null,
  score real not null default 0,
  eliminated boolean not null default false,
  had_bye boolean not null default false,
  constraint tp_pair unique (tid, player_id)
);
create index tournament_players_tid_idx on public.tournament_players (tid);

create table public.tournament_matches (
  id serial primary key,
  tid integer not null,
  round integer not null,
  white_id integer not null,
  black_id integer,
  game_code text,
  result text not null default '*'
);
create index tournament_matches_tid_round_idx on public.tournament_matches (tid, round, id);
create index tournament_matches_game_code_idx on public.tournament_matches (game_code);

create table public.creations (
  id serial primary key,
  name text not null,
  author_id integer not null,
  author_name text not null,
  kind text not null,
  data text not null,
  likes integer not null default 0,
  created_at bigint not null
);
create index creations_popular_idx on public.creations (likes desc, id desc);

-- Supabase Auth is the only password/session store. A trigger materializes the
-- numeric player row expected by the existing multiplayer and tournament code.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_name text := btrim(coalesce(new.raw_user_meta_data ->> 'name', ''));
  guest_account boolean := lower(coalesce(new.raw_user_meta_data ->> 'guest', 'false')) = 'true';
  player_name text;
begin
  -- Do not expose unverified registrations in public profiles/leaderboards.
  -- Anonymous guest accounts are the only profiles materialized immediately.
  if not guest_account and new.email_confirmed_at is null then
    return new;
  end if;
  if exists (select 1 from public.players where auth_user_id = new.id) then
    return new;
  end if;

  if guest_account then
    if requested_name !~ '^[[:alnum:]_.-]{3,20}$' then
      requested_name := 'Convidado' || replace(left(new.id::text, 8), '-', '');
    end if;
    player_name := requested_name;
  else
    if requested_name !~ '^[[:alnum:]_.-]{3,20}$' then
      raise exception 'Nome de jogador inválido. Use de 3 a 20 letras, números, ponto, hífen ou sublinhado.'
        using errcode = '23514';
    end if;
    player_name := requested_name;
  end if;

  insert into public.players (auth_user_id, name, guest, created_at)
  values (new.id, player_name, guest_account, floor(extract(epoch from clock_timestamp()) * 1000)::bigint);
  return new;
end;
$$;

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'ultimate_chess_auth_user_created'
      and tgrelid = 'auth.users'::regclass
      and not tgisinternal
  ) then
    create trigger ultimate_chess_auth_user_created
      after insert on auth.users
      for each row execute function public.handle_new_auth_user();
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgname = 'ultimate_chess_auth_user_confirmed'
      and tgrelid = 'auth.users'::regclass
      and not tgisinternal
  ) then
    create trigger ultimate_chess_auth_user_confirmed
      after update of email_confirmed_at on auth.users
      for each row execute function public.handle_new_auth_user();
  end if;
end;
$$;

-- Public-safe ID resolver used by row-level policies and Realtime. It exposes
-- only the caller's internal player id and does not expose auth_user_id.
create or replace function public.current_player_id()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.players as p where p.auth_user_id = (select auth.uid()) limit 1
$$;
revoke all on function public.current_player_id() from public;
grant execute on function public.current_player_id() to anon, authenticated;

alter table public.players enable row level security;
alter table public.games enable row level security;
alter table public.viewers enable row level security;
alter table public.chat enable row level security;
alter table public.friends enable row level security;
alter table public.tournaments enable row level security;
alter table public.tournament_players enable row level security;
alter table public.tournament_matches enable row level security;
alter table public.creations enable row level security;

create policy games_visible_read on public.games
  for select to anon, authenticated
  using (
    is_public
    or creator_id = public.current_player_id()
    or white_id = public.current_player_id()
    or black_id = public.current_player_id()
    or invitee_id = public.current_player_id()
  );

create policy chat_visible_read on public.chat
  for select to anon, authenticated
  using (
    scope = 'global'
    or exists (
      select 1 from public.games as g
      where scope = 'game:' || g.code
        and (
          g.is_public
          or g.creator_id = public.current_player_id()
          or g.white_id = public.current_player_id()
          or g.black_id = public.current_player_id()
          or g.invitee_id = public.current_player_id()
        )
    )
  );

create policy friends_participants_read on public.friends
  for select to authenticated
  using (from_id = public.current_player_id() or to_id = public.current_player_id());

create policy tournaments_public_read on public.tournaments
  for select to anon, authenticated using (true);
create policy tournament_players_public_read on public.tournament_players
  for select to anon, authenticated using (true);
create policy tournament_matches_public_read on public.tournament_matches
  for select to anon, authenticated using (true);
create policy creations_public_read on public.creations
  for select to anon, authenticated using (true);

-- API writes run only inside the Edge Function with the server-side service key.
-- Browser clients may read only the public or caller-authorized rows above.
revoke all on public.players, public.games, public.viewers, public.chat, public.friends,
  public.tournaments, public.tournament_players, public.tournament_matches, public.creations
  from anon, authenticated;
grant select on public.games, public.chat, public.friends, public.tournaments,
  public.tournament_players, public.tournament_matches, public.creations to anon, authenticated;
grant select (id, name, guest, elo, wins, losses, draws, xp, last_seen, created_at)
  on public.players to anon, authenticated;
grant all on public.players, public.games, public.viewers, public.chat, public.friends,
  public.tournaments, public.tournament_players, public.tournament_matches, public.creations
  to service_role;
grant usage, select on all sequences in schema public to service_role;
revoke all on all sequences in schema public from anon, authenticated;

-- Realtime broadcasts only rows readable under the policies above; the app keeps
-- polling as a fallback so gameplay remains available if Realtime is interrupted.
alter publication supabase_realtime add table public.games;
alter publication supabase_realtime add table public.chat;
alter publication supabase_realtime add table public.friends;
alter publication supabase_realtime add table public.tournaments;
alter publication supabase_realtime add table public.tournament_players;
alter publication supabase_realtime add table public.tournament_matches;
alter publication supabase_realtime add table public.creations;

notify pgrst, 'reload schema';
