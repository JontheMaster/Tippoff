-- Etappe 2: Wochenrunden
-- Je Wochenende eine Runde mit 2–3 Spielen. Die Edge Function „sync“ legt Runden an und füllt sie
-- automatisch auf. Admins können Spiele neu würfeln, gezielt wählen, entfernen oder hinzufügen.

-- ---------------------------------------------------------------- Einstellungen (genau eine Zeile)
create table public.settings (
  id               smallint primary key default 1 check (id = 1),
  games_per_round  smallint not null default 3 check (games_per_round between 1 and 5),
  rounds_ahead     smallint not null default 3 check (rounds_ahead between 1 and 6),
  house_seed       integer  not null default 100 check (house_seed >= 0),
  updated_at       timestamptz not null default now()
);
insert into public.settings default values;

-- ---------------------------------------------------------------- Admins
create table public.admins (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid());
$$;

-- ---------------------------------------------------------------- Runden
create table public.rounds (
  id             bigint generated always as identity primary key,
  weekend_start  date not null unique check (extract(isodow from weekend_start) = 5), -- Freitag
  opens_at       timestamptz not null,                                                -- Montag 00:00 Berlin
  target_games   smallint not null check (target_games between 0 and 5),
  created_at     timestamptz not null default now()
);

create table public.round_games (
  id              bigint generated always as identity primary key,
  round_id        bigint not null references public.rounds (id) on delete cascade,
  match_id        bigint not null references public.matches (match_id),
  picked_by       text not null check (picked_by in ('auto', 'admin')),
  picked_by_user  uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  removed_at      timestamptz,
  removed_reason  text
);
create index round_games_round_idx on public.round_games (round_id);
create index round_games_match_idx on public.round_games (match_id);
create index round_games_user_idx on public.round_games (picked_by_user);
-- Ein Spiel steht höchstens in einer aktiven Runde
create unique index round_games_match_active_uq on public.round_games (match_id) where removed_at is null;

-- ---------------------------------------------------------------- Rechte
alter table public.settings    enable row level security;
alter table public.admins      enable row level security;
alter table public.rounds      enable row level security;
alter table public.round_games enable row level security;

create policy "Einstellungen sind lesbar" on public.settings    for select to anon, authenticated using (true);
create policy "Runden sind lesbar"        on public.rounds      for select to anon, authenticated using (true);
create policy "Runden sind lesbar"        on public.round_games for select to anon, authenticated using (true);
create policy "Admins sehen sich selbst"  on public.admins      for select to authenticated using (user_id = (select auth.uid()));

revoke insert, update, delete, truncate on public.settings, public.admins, public.rounds, public.round_games
  from anon, authenticated;

-- ---------------------------------------------------------------- Views für die App
create view public.rounds_view
with (security_invoker = true) as
select
  r.id,
  r.weekend_start,
  r.opens_at,
  r.target_games,
  row_number() over (order by r.weekend_start) as round_no,
  count(rg.id)::int                            as active_games,
  min(m.kickoff_at)                            as first_kickoff,
  max(m.kickoff_at)                            as last_kickoff,
  case
    when now() < r.opens_at then 'upcoming'
    when now() < coalesce(max(m.kickoff_at), (r.weekend_start + 3)::timestamptz) then 'open'
    else 'done'
  end                                          as phase
from public.rounds r
left join public.round_games rg on rg.round_id = r.id and rg.removed_at is null
left join public.matches m on m.match_id = rg.match_id
group by r.id;

create view public.round_games_view
with (security_invoker = true) as
select
  rg.id          as round_game_id,
  rg.round_id,
  r.weekend_start,
  rg.picked_by,
  m.match_id,
  m.kickoff_at,
  m.kickoff_time_set,
  m.kickoff_at <= now() as kicked_off,
  m.status,
  m.our_side,
  m.result_home,
  m.result_guest,
  l.name         as league_name,
  l.class_name,
  l.ak,
  h.name         as home_name,
  h.short_name   as home_short,
  g.name         as guest_name,
  g.short_name   as guest_short,
  m.venue
from public.round_games rg
join public.rounds r  on r.id = rg.round_id
join public.matches m on m.match_id = rg.match_id
join public.leagues l on l.liga_id = m.liga_id
join public.teams h   on h.team_permanent_id = m.home_team_id
join public.teams g   on g.team_permanent_id = m.guest_team_id
where rg.removed_at is null;

grant select on public.rounds_view, public.round_games_view to anon, authenticated;

-- ---------------------------------------------------------------- Einsätze (Platzhalter bis Etappe 3)
-- Etappe 3 ersetzt beide Funktionen: Zählen der Einsätze und Erstatten über das Buchungsjournal.
create or replace function public.round_game_bets(p_round_game_id bigint, out bets integer, out coins integer)
language sql
stable
security definer
set search_path = ''
as $$ select 0, 0 $$;

create or replace function public.refund_round_game(p_round_game_id bigint, p_reason text)
returns void
language sql
security definer
set search_path = ''
as $$ select $$;

-- ---------------------------------------------------------------- Admin-Funktionen
-- Antwort: {needs_confirm, bets, coins} wenn Einsätze betroffen sind und p_confirm = false,
-- sonst {ok: true, ...}. Begonnene Spiele lassen sich nicht mehr ändern.

create or replace function public._admin_check_game(p_round_game_id bigint)
returns public.round_games
language plpgsql
security definer
set search_path = ''
as $$
declare
  rg public.round_games;
begin
  if not public.is_admin() then
    raise exception 'Kein Admin-Zugang' using errcode = '42501';
  end if;
  select * into rg from public.round_games where id = p_round_game_id and removed_at is null for update;
  if not found then
    raise exception 'Das Spiel ist nicht (mehr) in der Runde';
  end if;
  if (select kickoff_at from public.matches where match_id = rg.match_id) <= now() then
    raise exception 'Das Spiel hat schon begonnen und kann nicht mehr geändert werden';
  end if;
  return rg;
end;
$$;

create or replace function public._valid_candidate(p_round_id bigint, p_match_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.weekend_candidates c
    join public.rounds r on r.weekend_start = c.weekend_start
    where r.id = p_round_id
      and c.match_id = p_match_id
      and c.kickoff_time_set
      and c.kickoff_at > now()
      and not exists (select 1 from public.round_games x where x.match_id = c.match_id and x.removed_at is null)
  );
$$;

create or replace function public._random_candidate(p_round_id bigint, p_exclude bigint default null)
returns bigint
language sql
volatile
security definer
set search_path = ''
as $$
  select c.match_id
  from public.weekend_candidates c
  join public.rounds r on r.weekend_start = c.weekend_start
  where r.id = p_round_id
    and c.kickoff_time_set
    and c.kickoff_at > now()
    and c.match_id is distinct from p_exclude
    and not exists (select 1 from public.round_games x where x.match_id = c.match_id and x.removed_at is null)
  order by random()
  limit 1;
$$;

create or replace function public.admin_replace_game(p_round_game_id bigint, p_match_id bigint default null, p_confirm boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  rg public.round_games;
  b record;
  new_match bigint;
begin
  rg := public._admin_check_game(p_round_game_id);
  select * into b from public.round_game_bets(rg.id);
  if b.bets > 0 and not p_confirm then
    return jsonb_build_object('needs_confirm', true, 'bets', b.bets, 'coins', b.coins);
  end if;

  if p_match_id is null then
    new_match := public._random_candidate(rg.round_id, rg.match_id);
    if new_match is null then
      raise exception 'Kein anderes Spiel an diesem Wochenende verfügbar';
    end if;
  else
    if not public._valid_candidate(rg.round_id, p_match_id) then
      raise exception 'Dieses Spiel kann nicht gewählt werden (falsches Wochenende, schon in einer Runde oder ohne Anwurfzeit)';
    end if;
    new_match := p_match_id;
  end if;

  perform public.refund_round_game(rg.id, 'Spiel vom Admin getauscht');
  update public.round_games
     set removed_at = now(), removed_reason = case when p_match_id is null then 'admin: neu gewürfelt' else 'admin: getauscht' end
   where id = rg.id;
  insert into public.round_games (round_id, match_id, picked_by, picked_by_user)
  values (rg.round_id, new_match, 'admin', auth.uid());

  return jsonb_build_object('ok', true, 'match_id', new_match, 'refunded_bets', b.bets);
end;
$$;

create or replace function public.admin_remove_game(p_round_game_id bigint, p_confirm boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  rg public.round_games;
  b record;
begin
  rg := public._admin_check_game(p_round_game_id);
  select * into b from public.round_game_bets(rg.id);
  if b.bets > 0 and not p_confirm then
    return jsonb_build_object('needs_confirm', true, 'bets', b.bets, 'coins', b.coins);
  end if;
  perform public.refund_round_game(rg.id, 'Spiel vom Admin entfernt');
  update public.round_games set removed_at = now(), removed_reason = 'admin: entfernt' where id = rg.id;
  update public.rounds set target_games = greatest(target_games - 1, 0) where id = rg.round_id;
  return jsonb_build_object('ok', true, 'refunded_bets', b.bets);
end;
$$;

create or replace function public.admin_add_game(p_round_id bigint, p_match_id bigint default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_match bigint;
  active integer;
begin
  if not public.is_admin() then
    raise exception 'Kein Admin-Zugang' using errcode = '42501';
  end if;
  select count(*) into active from public.round_games where round_id = p_round_id and removed_at is null;
  if active >= 5 then
    raise exception 'Mehr als 5 Spiele pro Runde sind nicht möglich';
  end if;

  if p_match_id is null then
    new_match := public._random_candidate(p_round_id);
    if new_match is null then
      raise exception 'Kein weiteres Spiel an diesem Wochenende verfügbar';
    end if;
  else
    if not public._valid_candidate(p_round_id, p_match_id) then
      raise exception 'Dieses Spiel kann nicht gewählt werden (falsches Wochenende, schon in einer Runde oder ohne Anwurfzeit)';
    end if;
    new_match := p_match_id;
  end if;

  insert into public.round_games (round_id, match_id, picked_by, picked_by_user)
  values (p_round_id, new_match, 'admin', auth.uid());
  update public.rounds set target_games = least(active + 1, 5) where id = p_round_id;
  return jsonb_build_object('ok', true, 'match_id', new_match);
end;
$$;

-- Ausführungsrechte: Admin-Funktionen nur für angemeldete Nutzer (sie prüfen selbst is_admin()).
revoke all on function public.round_game_bets(bigint)                  from public, anon;
revoke all on function public.refund_round_game(bigint, text)          from public, anon, authenticated;
revoke all on function public._admin_check_game(bigint)                from public, anon, authenticated;
revoke all on function public._valid_candidate(bigint, bigint)         from public, anon, authenticated;
revoke all on function public._random_candidate(bigint, bigint)        from public, anon, authenticated;
revoke all on function public.admin_replace_game(bigint, bigint, boolean) from public, anon;
revoke all on function public.admin_remove_game(bigint, boolean)       from public, anon;
revoke all on function public.admin_add_game(bigint, bigint)           from public, anon;
grant execute on function public.round_game_bets(bigint)                  to authenticated;
grant execute on function public.admin_replace_game(bigint, bigint, boolean) to authenticated;
grant execute on function public.admin_remove_game(bigint, boolean)       to authenticated;
grant execute on function public.admin_add_game(bigint, bigint)           to authenticated;
grant execute on function public.is_admin()                               to anon, authenticated;
