-- Repair the game-row values in tournament round commits after the initial
-- integration migration; no existing games or tournament results are changed.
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
