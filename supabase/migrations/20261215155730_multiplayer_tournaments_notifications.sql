-- Multiplayer and tournament integrity, persistent notifications, and local-safe
-- recovery support. Additive: existing game/tournament records are retained.

create extension if not exists pg_cron with schema pg_catalog;

alter table public.games
  add column if not exists revision integer not null default 0;

create index if not exists games_waiting_created_idx
  on public.games (created_at)
  where status = 'waiting';

create table if not exists public.notifications (
  id serial primary key,
  recipient_id integer not null references public.players(id) on delete cascade,
  actor_id integer references public.players(id) on delete set null,
  kind text not null,
  title text not null,
  body text not null,
  href text not null,
  dedupe_key text unique,
  created_at bigint not null,
  read_at bigint
);
create index if not exists notifications_recipient_id_created_at_idx
  on public.notifications (recipient_id, created_at desc, id desc);
create index if not exists notifications_unread_idx
  on public.notifications (recipient_id, id desc)
  where read_at is null;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.tournament_players'::regclass and conname = 'tournament_players_tournament_fk') then
    alter table public.tournament_players
      add constraint tournament_players_tournament_fk
      foreign key (tid) references public.tournaments(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.tournament_players'::regclass and conname = 'tournament_players_player_fk') then
    alter table public.tournament_players
      add constraint tournament_players_player_fk
      foreign key (player_id) references public.players(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.tournament_matches'::regclass and conname = 'tournament_matches_tournament_fk') then
    alter table public.tournament_matches
      add constraint tournament_matches_tournament_fk
      foreign key (tid) references public.tournaments(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.tournament_matches'::regclass and conname = 'tournament_matches_game_code_fk') then
    alter table public.tournament_matches
      add constraint tournament_matches_game_code_fk
      foreign key (game_code) references public.games(code) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.games'::regclass and conname = 'games_tournament_fk') then
    alter table public.games
      add constraint games_tournament_fk
      foreign key (tournament_id) references public.tournaments(id) on delete restrict;
  end if;
end;
$$;

alter table public.notifications enable row level security;
drop policy if exists notifications_recipient_read on public.notifications;
create policy notifications_recipient_read on public.notifications
  for select to authenticated
  using (recipient_id = public.current_player_id());

revoke all on public.notifications from public, anon, authenticated;
grant select on public.notifications to authenticated;
grant all on public.notifications to service_role;
grant usage, select on sequence public.notifications_id_seq to service_role;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    execute 'alter publication supabase_realtime add table public.notifications';
  end if;
end;
$$;

-- Database triggers keep social/game notifications atomic with the event that
-- caused them, regardless of whether the caller is Node or an Edge Function.
create or replace function public.notify_friend_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id integer;
  v_recipient_id integer;
  v_actor_name text;
  v_title text;
  v_body text;
  v_kind text;
  v_key text;
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    v_actor_id := new.from_id;
    v_recipient_id := new.to_id;
    v_kind := 'friend_request';
    v_title := 'Novo pedido de amizade';
    v_key := 'friend:' || new.id::text || ':request';
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    v_actor_id := new.to_id;
    v_recipient_id := new.from_id;
    v_kind := 'friend_accepted';
    v_title := 'Pedido de amizade aceito';
    v_key := 'friend:' || new.id::text || ':accepted';
  else
    return new;
  end if;

  select name into v_actor_name from public.players where id = v_actor_id;
  if tg_op = 'INSERT' then
    v_body := coalesce(v_actor_name, 'Um jogador') || ' enviou um pedido de amizade.';
  else
    v_body := coalesce(v_actor_name, 'Um jogador') || ' aceitou seu pedido de amizade.';
  end if;
  insert into public.notifications
    (recipient_id, actor_id, kind, title, body, href, dedupe_key, created_at)
  values
    (v_recipient_id, v_actor_id, v_kind, v_title, v_body, '/community/', v_key,
     floor(extract(epoch from clock_timestamp()) * 1000)::bigint)
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;

drop trigger if exists friends_notify_events on public.friends;
create trigger friends_notify_events
  after insert or update of status on public.friends
  for each row execute function public.notify_friend_event();

create or replace function public.notify_game_invite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_name text;
begin
  if new.status <> 'waiting' or new.invitee_id is null then
    return new;
  end if;
  select name into v_actor_name from public.players where id = new.creator_id;
  insert into public.notifications
    (recipient_id, actor_id, kind, title, body, href, dedupe_key, created_at)
  values
    (new.invitee_id, new.creator_id, 'game_invite', 'Novo desafio de xadrez',
     coalesce(v_actor_name, 'Um jogador') || ' convidou você para uma partida.',
     '/multiplayer/room/?code=' || new.code, 'game:' || new.code || ':invited:' || new.invitee_id::text,
     floor(extract(epoch from clock_timestamp()) * 1000)::bigint)
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;

drop trigger if exists games_notify_invite on public.games;
create trigger games_notify_invite
  after insert on public.games
  for each row execute function public.notify_game_invite();

create or replace function public.notify_game_join()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_joiner_id integer;
  v_joiner_name text;
begin
  if old.status <> 'waiting' or new.status <> 'active' then
    return new;
  end if;
  if old.white_id is null then
    v_joiner_id := new.white_id;
  elsif old.black_id is null then
    v_joiner_id := new.black_id;
  else
    return new;
  end if;
  if v_joiner_id is null or v_joiner_id = new.creator_id then
    return new;
  end if;
  select name into v_joiner_name from public.players where id = v_joiner_id;
  insert into public.notifications
    (recipient_id, actor_id, kind, title, body, href, dedupe_key, created_at)
  values
    (new.creator_id, v_joiner_id, 'game_joined', 'Adversário entrou na sala',
     coalesce(v_joiner_name, 'Um jogador') || ' entrou na sua partida.',
     '/multiplayer/room/?code=' || new.code, 'game:' || new.code || ':joined:' || v_joiner_id::text,
     floor(extract(epoch from clock_timestamp()) * 1000)::bigint)
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;

drop trigger if exists games_notify_join on public.games;
create trigger games_notify_join
  after update of status on public.games
  for each row execute function public.notify_game_join();

revoke all on function public.notify_friend_event() from public, anon, authenticated;
revoke all on function public.notify_game_invite() from public, anon, authenticated;
revoke all on function public.notify_game_join() from public, anon, authenticated;

-- Creation and creator enrollment are one transaction so a failed signup cannot
-- leave an ownerless tournament behind.
create or replace function public.create_tournament(
  p_name text,
  p_format text,
  p_variant text,
  p_time_base integer,
  p_inc integer,
  p_creator_id integer,
  p_created_at bigint
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tournament_id integer;
begin
  if p_format not in ('elim', 'swiss')
     or p_variant is null or length(p_variant) > 900
     or p_time_base < 60000 or p_time_base > 3600000
     or p_inc < 0 or p_inc > 30000
     or p_name is null or length(btrim(p_name)) not between 1 and 40
     or not exists (select 1 from public.players where id = p_creator_id) then
    raise exception 'Invalid tournament creation request' using errcode = '22023';
  end if;

  insert into public.tournaments (name, format, variant, time_base, inc, creator_id, created_at)
  values (btrim(p_name), p_format, p_variant, p_time_base, p_inc, p_creator_id, p_created_at)
  returning id into v_tournament_id;

  insert into public.tournament_players (tid, player_id)
  values (v_tournament_id, p_creator_id);

  return v_tournament_id;
end;
$$;

-- Lock the tournament while changing its roster so a join/leave cannot race
-- with the first round being committed.
create or replace function public.join_tournament(p_tid integer, p_player_id integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tournament public.tournaments%rowtype;
  v_player_name text;
  v_inserted integer;
begin
  select * into v_tournament
  from public.tournaments
  where id = p_tid
  for update;
  if not found or v_tournament.status <> 'open'
     or not exists (select 1 from public.players where id = p_player_id) then
    return false;
  end if;

  insert into public.tournament_players (tid, player_id)
  values (p_tid, p_player_id)
  on conflict (tid, player_id) do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted > 0 and p_player_id <> v_tournament.creator_id then
    select name into v_player_name from public.players where id = p_player_id;
    insert into public.notifications
      (recipient_id, actor_id, kind, title, body, href, created_at)
    values
      (v_tournament.creator_id, p_player_id, 'tournament_join', 'Nova inscrição em torneio',
       coalesce(v_player_name, 'Um jogador') || ' entrou em "' || v_tournament.name || '".',
       '/tournaments/0/?id=' || p_tid::text,
       floor(extract(epoch from clock_timestamp()) * 1000)::bigint);
  end if;
  return true;
end;
$$;

create or replace function public.leave_tournament(p_tid integer, p_player_id integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  select status into v_status from public.tournaments where id = p_tid for update;
  if not found or v_status <> 'open' then
    return false;
  end if;
  delete from public.tournament_players
  where tid = p_tid and player_id = p_player_id;
  return true;
end;
$$;

-- Only the creator may delete an open tournament. Related, unstarted room data
-- is removed in the same transaction; an active match always blocks deletion.
create or replace function public.delete_tournament(p_tid integer, p_creator_id integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tournament public.tournaments%rowtype;
begin
  -- Match the game-then-tournament lock order used by finish_game.
  perform 1 from public.games where tournament_id = p_tid order by id for update;

  select * into v_tournament
  from public.tournaments
  where id = p_tid
  for update;
  if not found or v_tournament.creator_id <> p_creator_id or v_tournament.status <> 'open' then
    return false;
  end if;
  if exists (
    select 1 from public.games
    where tournament_id = p_tid and status = 'active'
  ) then
    return false;
  end if;

  delete from public.chat c
  using public.games g
  where g.tournament_id = p_tid and c.scope = 'game:' || g.code;
  delete from public.viewers v
  using public.games g
  where g.tournament_id = p_tid and v.code = g.code;
  delete from public.notifications
  where href = '/tournaments/0/?id=' || p_tid::text;
  delete from public.tournament_matches where tid = p_tid;
  delete from public.games where tournament_id = p_tid;
  delete from public.tournament_players where tid = p_tid;
  delete from public.tournaments where id = p_tid;
  return true;
end;
$$;

-- Atomically commits all pairings and game rows for one round. The expected
-- round is a compare-and-swap token: duplicate start/advance requests are safe.
create or replace function public.commit_tournament_round(
  p_tid integer,
  p_expected_round integer,
  p_max_rounds integer,
  p_pairs jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tournament public.tournaments%rowtype;
  v_next_round integer;
  v_max_rounds integer;
  v_eligible_count integer;
  v_assigned_count integer;
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  v_pair jsonb;
  v_white_id integer;
  v_black_id integer;
  v_code text;
  v_fen text;
begin
  select * into v_tournament
  from public.tournaments
  where id = p_tid
  for update;
  if not found or v_tournament.status not in ('open', 'running')
     or v_tournament.round <> p_expected_round
     or p_pairs is null or jsonb_typeof(p_pairs) <> 'array' then
    return false;
  end if;
  if jsonb_array_length(p_pairs) = 0 then
    return false;
  end if;

  if v_tournament.status = 'open' then
    if p_expected_round <> 0 or p_max_rounds is null or p_max_rounds < 1 then
      return false;
    end if;
    v_max_rounds := p_max_rounds;
  else
    if p_expected_round < 1 or p_expected_round >= v_tournament.max_rounds then
      return false;
    end if;
    if exists (
      select 1 from public.tournament_matches
      where tid = p_tid and round = p_expected_round and result = '*'
    ) then
      return false;
    end if;
    v_max_rounds := v_tournament.max_rounds;
  end if;

  if exists (
    select 1 from public.tournament_matches
    where tid = p_tid and round = p_expected_round + 1
  ) then
    return false;
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_pairs) as p(value)
    where jsonb_typeof(p.value) <> 'object'
       or not (p.value ? 'whiteId')
       or not (p.value ? 'blackId')
       or jsonb_typeof(p.value -> 'whiteId') <> 'number'
       or (p.value -> 'blackId') <> 'null'::jsonb
          and jsonb_typeof(p.value -> 'blackId') <> 'number'
  ) then
    return false;
  end if;

  select count(*) into v_eligible_count
  from public.tournament_players
  where tid = p_tid and eliminated = false;

  select count(*) into v_assigned_count
  from (
    select (p.value ->> 'whiteId')::integer as player_id
    from jsonb_array_elements(p_pairs) as p(value)
    union all
    select (p.value ->> 'blackId')::integer
    from jsonb_array_elements(p_pairs) as p(value)
    where (p.value -> 'blackId') <> 'null'::jsonb
  ) assigned;
  if v_assigned_count <> v_eligible_count then
    return false;
  end if;

  if exists (
    select 1 from (
      select (p.value ->> 'whiteId')::integer as player_id
      from jsonb_array_elements(p_pairs) as p(value)
      union all
      select (p.value ->> 'blackId')::integer
      from jsonb_array_elements(p_pairs) as p(value)
      where (p.value -> 'blackId') <> 'null'::jsonb
    ) assigned
    group by player_id
    having count(*) > 1
  ) then
    return false;
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_pairs) as p(value)
    left join public.tournament_players w
      on w.tid = p_tid and w.player_id = (p.value ->> 'whiteId')::integer and w.eliminated = false
    where w.id is null
       or ((p.value -> 'blackId') <> 'null'::jsonb and not exists (
         select 1 from public.tournament_players b
         where b.tid = p_tid and b.player_id = (p.value ->> 'blackId')::integer and b.eliminated = false
       ))
       or (p.value -> 'blackId') <> 'null'::jsonb
          and (p.value ->> 'blackId')::integer = (p.value ->> 'whiteId')::integer
  ) then
    return false;
  end if;

  v_next_round := p_expected_round + 1;
  for v_pair in select value from jsonb_array_elements(p_pairs)
  loop
    v_white_id := (v_pair ->> 'whiteId')::integer;
    if (v_pair -> 'blackId') = 'null'::jsonb then
      insert into public.tournament_matches (tid, round, white_id, black_id, result)
      values (p_tid, v_next_round, v_white_id, null, '1-0');
      update public.tournament_players
      set score = score + 1,
          had_bye = case when v_tournament.format = 'swiss' then true else had_bye end
      where tid = p_tid and player_id = v_white_id;
      continue;
    end if;

    v_black_id := (v_pair ->> 'blackId')::integer;
    v_code := nullif(v_pair ->> 'code', '');
    v_fen := nullif(v_pair ->> 'fen', '');
    if v_code is null or v_fen is null then
      raise exception 'Tournament pairing is missing its game code or start position' using errcode = '22023';
    end if;

    insert into public.games (
      code, variant, white_id, black_id, creator_id, start_fen, fen, moves, status, result,
      time_base, inc, white_ms, black_ms, last_move_at, is_public, rated, tournament_id, revision, created_at
    ) values (
      v_code, v_tournament.variant, v_white_id, v_black_id, v_white_id, v_fen, v_fen, '[]'::jsonb, 'active', '*',
      v_tournament.time_base, v_tournament.inc, v_tournament.time_base, v_tournament.time_base,
      v_now, true, true, p_tid, 0, v_now
    );
    insert into public.tournament_matches (tid, round, white_id, black_id, game_code)
    values (p_tid, v_next_round, v_white_id, v_black_id, v_code);
  end loop;

  update public.tournaments
  set round = v_next_round, max_rounds = v_max_rounds, status = 'running'
  where id = p_tid;

  insert into public.notifications
    (recipient_id, actor_id, kind, title, body, href, dedupe_key, created_at)
  select tp.player_id, v_tournament.creator_id,
         case when v_next_round = 1 then 'tournament_started' else 'tournament_round' end,
         case when v_next_round = 1 then 'Torneio iniciado' else 'Nova rodada do torneio' end,
         v_tournament.name || ' — Rodada ' || v_next_round::text || ' disponível.',
         '/tournaments/0/?id=' || p_tid::text,
         'tournament:' || p_tid::text || ':round:' || v_next_round::text || ':' || tp.player_id::text,
         v_now
  from public.tournament_players tp
  where tp.tid = p_tid and tp.eliminated = false
  on conflict (dedupe_key) do nothing;

  return true;
end;
$$;

-- Records one result once and updates tournament scores under a row lock. The
-- caller may safely retry after a timeout; the returned ready flag is derived
-- from the committed match set, not from the individual request.
create or replace function public.complete_tournament_match(
  p_tid integer,
  p_game_code text,
  p_result text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tournament public.tournaments%rowtype;
  v_match public.tournament_matches%rowtype;
  v_changed boolean := false;
  v_ready boolean := false;
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  v_winner integer;
  v_loser integer;
  v_body text;
begin
  if p_result not in ('1-0', '0-1', '1/2-1/2') then
    raise exception 'Invalid tournament game result' using errcode = '22023';
  end if;

  select * into v_tournament
  from public.tournaments
  where id = p_tid
  for update;
  if not found or v_tournament.status = 'finished' then
    return jsonb_build_object('changed', false, 'ready', false);
  end if;

  select * into v_match
  from public.tournament_matches
  where tid = p_tid and game_code = p_game_code
  for update;
  if not found then
    return jsonb_build_object('changed', false, 'ready', false);
  end if;

  if v_match.result = '*' then
    update public.tournament_matches set result = p_result where id = v_match.id;
    v_changed := true;
    if v_tournament.format = 'elim' then
      -- Tie-break rule: a draw advances Black (Armageddon).
      v_winner := case when p_result = '1-0' then v_match.white_id else v_match.black_id end;
      v_loser := case when v_winner = v_match.white_id then v_match.black_id else v_match.white_id end;
      update public.tournament_players
      set score = score + 1
      where tid = p_tid and player_id = v_winner;
      update public.tournament_players
      set eliminated = true
      where tid = p_tid and player_id = v_loser;
    else
      update public.tournament_players
      set score = score + case when p_result = '1-0' then 1 else case when p_result = '1/2-1/2' then 0.5 else 0 end end
      where tid = p_tid and player_id = v_match.white_id;
      update public.tournament_players
      set score = score + case when p_result = '0-1' then 1 else case when p_result = '1/2-1/2' then 0.5 else 0 end end
      where tid = p_tid and player_id = v_match.black_id;
    end if;

    v_body := v_tournament.name || ' — resultado ' || p_result || '.';
    insert into public.notifications
      (recipient_id, actor_id, kind, title, body, href, dedupe_key, created_at)
    select participant.player_id, null, 'tournament_match', 'Resultado de partida do torneio', v_body,
           '/tournaments/0/?id=' || p_tid::text,
           'tournament:' || p_tid::text || ':match:' || v_match.id::text || ':' || participant.player_id::text,
           v_now
    from public.tournament_players participant
    where participant.tid = p_tid
      and participant.player_id in (v_match.white_id, v_match.black_id)
    on conflict (dedupe_key) do nothing;
  end if;

  select not exists (
    select 1 from public.tournament_matches
    where tid = p_tid and round = v_tournament.round and result = '*'
  ) into v_ready;
  return jsonb_build_object('changed', v_changed, 'ready', v_ready);
end;
$$;

-- Finalization and prize XP are atomic and idempotent. Non-final rounds return
-- false so the API can create the next round using the same CAS round commit.
create or replace function public.finalize_tournament(p_tid integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tournament public.tournaments%rowtype;
  v_winner integer;
  v_winner_name text;
  v_alive integer;
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  select * into v_tournament
  from public.tournaments
  where id = p_tid
  for update;
  if not found or v_tournament.status <> 'running' or v_tournament.round < 1 then
    return jsonb_build_object('finished', false, 'winnerId', null);
  end if;
  if exists (
    select 1 from public.tournament_matches
    where tid = p_tid and round = v_tournament.round and result = '*'
  ) then
    return jsonb_build_object('finished', false, 'winnerId', null);
  end if;

  if v_tournament.format = 'elim' then
    select count(*) into v_alive
    from public.tournament_players
    where tid = p_tid and eliminated = false;
    if v_alive > 1 then
      return jsonb_build_object('finished', false, 'winnerId', null);
    end if;
    select player_id into v_winner
    from public.tournament_players
    where tid = p_tid and eliminated = false
    order by score desc, player_id
    limit 1;
  else
    if v_tournament.round < v_tournament.max_rounds then
      return jsonb_build_object('finished', false, 'winnerId', null);
    end if;
    select participant.player_id into v_winner
    from public.tournament_players participant
    left join public.players player on player.id = participant.player_id
    where participant.tid = p_tid
    order by participant.score desc, coalesce(player.elo, 0) desc, participant.player_id
    limit 1;
  end if;

  update public.tournaments
  set status = 'finished', winner_id = v_winner
  where id = p_tid and status = 'running';
  if not found then
    return jsonb_build_object('finished', false, 'winnerId', null);
  end if;
  if v_winner is not null then
    update public.players set xp = xp + 150 where id = v_winner;
    select name into v_winner_name from public.players where id = v_winner;
  end if;

  insert into public.notifications
    (recipient_id, actor_id, kind, title, body, href, dedupe_key, created_at)
  select participant.player_id, null, 'tournament_finished', 'Torneio encerrado',
         case when participant.player_id = v_winner then 'Você venceu ' || v_tournament.name || '!'
              else v_tournament.name || ' terminou. Campeão: ' || coalesce(v_winner_name, '—') || '.' end,
         '/tournaments/0/?id=' || p_tid::text,
         'tournament:' || p_tid::text || ':finished:' || participant.player_id::text,
         v_now
  from public.tournament_players participant
  where participant.tid = p_tid
  on conflict (dedupe_key) do nothing;

  return jsonb_build_object('finished', true, 'winnerId', v_winner);
end;
$$;

-- Game completion, rating/statistics, tournament score, and final prizes commit
-- together. Row locks are acquired by player id so concurrent finishes cannot
-- overwrite counters or deadlock while applying Elo deltas.
create or replace function public.finish_game(
  p_game_id integer,
  p_expected_revision integer,
  p_result text,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game public.games%rowtype;
  v_player_id integer;
  v_white_elo integer;
  v_black_elo integer;
  v_white_score double precision;
  v_expected_white double precision;
  v_rating_delta integer;
  v_tournament_outcome jsonb;
begin
  if p_result is null or p_result not in ('1-0', '0-1', '1/2-1/2') then
    raise exception 'Invalid game result' using errcode = '22023';
  end if;

  update public.games
  set status = 'finished', result = p_result, reason = coalesce(p_reason, ''),
      white_ms = case when coalesce(p_reason, '') like 'Tempo esgotado%' and p_result = '0-1' then 0 else white_ms end,
      black_ms = case when coalesce(p_reason, '') like 'Tempo esgotado%' and p_result = '1-0' then 0 else black_ms end,
      draw_offer = null, revision = revision + 1
  where id = p_game_id and status = 'active' and revision = p_expected_revision
  returning * into v_game;
  if not found then
    return false;
  end if;

  if v_game.white_id is not null and v_game.black_id is not null
     and v_game.white_id <> v_game.black_id then
    for v_player_id in
      select assigned.player_id
      from unnest(array[v_game.white_id, v_game.black_id]) as assigned(player_id)
      order by assigned.player_id
    loop
      perform 1 from public.players where id = v_player_id for update;
    end loop;

    select elo into v_white_elo from public.players where id = v_game.white_id;
    select elo into v_black_elo from public.players where id = v_game.black_id;
    if v_white_elo is not null and v_black_elo is not null then
      v_white_score := case p_result
        when '1-0' then 1.0
        when '0-1' then 0.0
        else 0.5
      end;
      v_expected_white := 1.0::double precision / (1.0::double precision + power(
        10.0::double precision,
        (v_black_elo::double precision - v_white_elo::double precision) / 400.0::double precision
      ));
      v_rating_delta := case when v_game.rated
        then floor(32.0 * (v_white_score - v_expected_white) + 0.5)::integer
        else 0
      end;

      update public.players
      set elo = elo + v_rating_delta,
          wins = wins + case when v_white_score = 1.0 then 1 else 0 end,
          losses = losses + case when v_white_score = 0.0 then 1 else 0 end,
          draws = draws + case when v_white_score = 0.5 then 1 else 0 end,
          xp = xp + case when v_white_score = 1.0 then 30 when v_white_score = 0.5 then 15 else 8 end
      where id = v_game.white_id;

      update public.players
      set elo = elo - v_rating_delta,
          wins = wins + case when v_white_score = 0.0 then 1 else 0 end,
          losses = losses + case when v_white_score = 1.0 then 1 else 0 end,
          draws = draws + case when v_white_score = 0.5 then 1 else 0 end,
          xp = xp + case when v_white_score = 0.0 then 30 when v_white_score = 0.5 then 15 else 8 end
      where id = v_game.black_id;
    end if;
  end if;

  if v_game.tournament_id is not null then
    v_tournament_outcome := public.complete_tournament_match(
      v_game.tournament_id, v_game.code, p_result
    );
    if coalesce((v_tournament_outcome ->> 'changed')::boolean, false) = false then
      raise exception 'Tournament match did not accept the game result' using errcode = '23514';
    end if;
    perform public.finalize_tournament(v_game.tournament_id);
  end if;

  return true;
end;
$$;

-- A legal move and its terminal result share one transaction. This closes the
-- race where a resignation or draw action could finish a just-mated position.
create or replace function public.commit_game_move(
  p_game_id integer,
  p_expected_revision integer,
  p_expected_fen text,
  p_moves jsonb,
  p_fen text,
  p_white_ms integer,
  p_black_ms integer,
  p_last_move_at bigint,
  p_result text,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game public.games%rowtype;
begin
  if p_moves is null or jsonb_typeof(p_moves) <> 'array'
     or p_fen is null or p_white_ms < 0 or p_black_ms < 0
     or (p_result is not null and p_result not in ('1-0', '0-1', '1/2-1/2')) then
    raise exception 'Invalid game move commit' using errcode = '22023';
  end if;

  update public.games
  set moves = p_moves, fen = p_fen, white_ms = p_white_ms, black_ms = p_black_ms,
      last_move_at = p_last_move_at, draw_offer = null, revision = revision + 1
  where id = p_game_id and status = 'active'
    and revision = p_expected_revision and fen = p_expected_fen
  returning * into v_game;
  if not found then
    return false;
  end if;

  if p_result is not null and not public.finish_game(v_game.id, v_game.revision, p_result, p_reason) then
    raise exception 'Terminal game result lost its revision token' using errcode = '40001';
  end if;

  return true;
end;
$$;

-- A database-side expiry covers idle deployments. Only waiting, unjoined rooms
-- older than ten minutes are changed; active clocks and games are never touched.
create or replace function public.expire_unjoined_games()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  v_expired_count integer := 0;
begin
  with expired as (
    update public.games
    set status = 'expired', result = '*', reason = 'Sala expirada após 10 minutos sem adversário',
        draw_offer = null, revision = revision + 1
    where status = 'waiting'
      and created_at <= v_now - 600000
      and tournament_id is null
      and (white_id is null or black_id is null)
    returning code, creator_id, invitee_id
  ), recipients as (
    select code, creator_id as recipient_id from expired
    union
    select code, invitee_id as recipient_id from expired where invitee_id is not null
  ), notified as (
    insert into public.notifications
      (recipient_id, actor_id, kind, title, body, href, dedupe_key, created_at)
    select recipient_id, null, 'game_expired', 'Sala expirada',
           'Uma sala sem adversário foi encerrada após 10 minutos.', '/multiplayer/',
           'game:' || code || ':expired:' || recipient_id::text, v_now
    from recipients
    on conflict (dedupe_key) do nothing
    returning id
  )
  select count(*)::integer into v_expired_count from expired;

  return v_expired_count;
end;
$$;

revoke all on function public.create_tournament(text, text, text, integer, integer, integer, bigint) from public, anon, authenticated;
revoke all on function public.join_tournament(integer, integer) from public, anon, authenticated;
revoke all on function public.leave_tournament(integer, integer) from public, anon, authenticated;
revoke all on function public.delete_tournament(integer, integer) from public, anon, authenticated;
revoke all on function public.commit_tournament_round(integer, integer, integer, jsonb) from public, anon, authenticated;
revoke all on function public.complete_tournament_match(integer, text, text) from public, anon, authenticated;
revoke all on function public.finalize_tournament(integer) from public, anon, authenticated;
revoke all on function public.expire_unjoined_games() from public, anon, authenticated;
revoke all on function public.finish_game(integer, integer, text, text) from public, anon, authenticated;
revoke all on function public.commit_game_move(integer, integer, text, jsonb, text, integer, integer, bigint, text, text) from public, anon, authenticated;
grant execute on function public.create_tournament(text, text, text, integer, integer, integer, bigint) to service_role;
grant execute on function public.join_tournament(integer, integer) to service_role;
grant execute on function public.leave_tournament(integer, integer) to service_role;
grant execute on function public.delete_tournament(integer, integer) to service_role;
grant execute on function public.commit_tournament_round(integer, integer, integer, jsonb) to service_role;
grant execute on function public.finalize_tournament(integer) to service_role;
grant execute on function public.expire_unjoined_games() to service_role;
grant execute on function public.finish_game(integer, integer, text, text) to service_role;
grant execute on function public.commit_game_move(integer, integer, text, jsonb, text, integer, integer, bigint, text, text) to service_role;

do $$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id from cron.job where jobname = 'ultimate_chess_expire_unjoined_games';
  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;
  perform cron.schedule(
    'ultimate_chess_expire_unjoined_games',
    '* * * * *',
    'select public.expire_unjoined_games();'
  );
end;
$$;

notify pgrst, 'reload schema';
