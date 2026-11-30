-- Etappe 3: Profile mit Einladungscode, Coins (Buchungsjournal), Tipps, Pool-Abrechnung, Rangliste.
-- Alle Schreibvorgänge laufen über Funktionen. Guthaben = Summe des Buchungsjournals.

-- ---------------------------------------------------------------- Einstellungen erweitern
alter table public.settings
  add column start_coins  integer not null default 1000 check (start_coins >= 0),
  add column weekly_coins integer not null default 100  check (weekly_coins >= 0),
  add column floor_coins  integer not null default 50   check (floor_coins >= 0),
  add column min_stake    integer not null default 10   check (min_stake >= 1);

-- ---------------------------------------------------------------- Profile & Einladungscodes
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  nickname    text not null check (char_length(nickname) between 2 and 20),
  created_at  timestamptz not null default now()
);
create unique index profiles_nickname_uq on public.profiles (lower(nickname));

create table public.invite_codes (
  code        text primary key check (code ~ '^[A-Z0-9-]{4,24}$'),
  uses_left   integer not null check (uses_left >= 0),
  note        text,
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index invite_codes_created_by_idx on public.invite_codes (created_by);

-- ---------------------------------------------------------------- Abrechnungsstand je Rundenspiel
alter table public.round_games
  add column settled_result text check (settled_result in ('home', 'guest', 'void')),
  add column settled_at     timestamptz;

-- ---------------------------------------------------------------- Tipps
create table public.bets (
  id             bigint generated always as identity primary key,
  user_id        uuid not null references public.profiles (id) on delete cascade,
  round_game_id  bigint not null references public.round_games (id) on delete cascade,
  side           text not null check (side in ('home', 'guest')),
  stake          integer not null check (stake > 0),
  status         text not null default 'open' check (status in ('open', 'won', 'lost', 'refunded')),
  payout         integer,
  refund_reason  text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  settled_at     timestamptz,
  unique (user_id, round_game_id)
);
create index bets_round_game_idx on public.bets (round_game_id);

-- ---------------------------------------------------------------- Buchungsjournal
create table public.ledger (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  amount      integer not null,
  reason      text not null check (reason in ('start', 'weekly', 'floor', 'bet', 'payout', 'refund', 'correction')),
  bet_id      bigint references public.bets (id) on delete set null,
  note        text,
  created_at  timestamptz not null default now()
);
create index ledger_user_idx on public.ledger (user_id, created_at);
create index ledger_bet_idx on public.ledger (bet_id);

-- ---------------------------------------------------------------- Rechte
alter table public.profiles     enable row level security;
alter table public.invite_codes enable row level security;
alter table public.bets         enable row level security;
alter table public.ledger       enable row level security;

create policy "Spitznamen sind für Angemeldete sichtbar" on public.profiles
  for select to authenticated using (true);
create policy "Codes sehen nur Admins" on public.invite_codes
  for select to authenticated using ((select public.is_admin()));
create policy "Eigene Buchungen" on public.ledger
  for select to authenticated using (user_id = (select auth.uid()));
-- Eigene Tipps immer, fremde erst ab Anwurf
create policy "Eigene Tipps, fremde ab Anwurf" on public.bets
  for select to authenticated using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.round_games rg
      join public.matches m on m.match_id = rg.match_id
      where rg.id = bets.round_game_id and m.kickoff_at <= now()
    )
  );

revoke insert, update, delete, truncate on public.profiles, public.invite_codes, public.bets, public.ledger
  from anon, authenticated;

-- ---------------------------------------------------------------- Hilfsfunktionen
-- Montag 00:00 (Europe/Berlin) der Woche von ts
create or replace function public.berlin_week_start(ts timestamptz default now())
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select date_trunc('week', ts at time zone 'Europe/Berlin') at time zone 'Europe/Berlin';
$$;

create or replace function public._balance(p_user uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(amount), 0)::int from public.ledger where user_id = p_user;
$$;

create or replace function public.my_balance()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select public._balance(auth.uid());
$$;

-- ---------------------------------------------------------------- Profil anlegen (Onboarding)
create or replace function public.redeem_invite(p_code text, p_nickname text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid    uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_nick text := btrim(coalesce(p_nickname, ''));
  s      public.settings;
begin
  if uid is null then
    raise exception 'Bitte melde dich zuerst an';
  end if;
  if exists (select 1 from public.profiles where id = uid) then
    raise exception 'Du hast schon ein Profil';
  end if;
  if char_length(v_nick) < 2 or char_length(v_nick) > 20 then
    raise exception 'Der Spitzname braucht 2 bis 20 Zeichen';
  end if;
  if exists (select 1 from public.profiles where lower(nickname) = lower(v_nick)) then
    raise exception 'Der Spitzname ist schon vergeben';
  end if;
  -- Admins brauchen keinen Code
  if not public.is_admin() then
    update public.invite_codes set uses_left = uses_left - 1 where code = v_code and uses_left > 0;
    if not found then
      raise exception 'Der Einladungscode ist ungültig oder schon aufgebraucht';
    end if;
  end if;

  insert into public.profiles (id, nickname) values (uid, v_nick);
  select * into s from public.settings where id = 1;
  insert into public.ledger (user_id, amount, reason, note) values (uid, s.start_coins, 'start', 'Startguthaben');
  return jsonb_build_object('ok', true, 'balance', s.start_coins);
end;
$$;

-- ---------------------------------------------------------------- Tippen
create or replace function public.place_bet(p_round_game_id bigint, p_side text, p_stake integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid   uuid := auth.uid();
  s     public.settings;
  g     record;
  b     public.bets;
  bal   integer;
  diff  integer;
begin
  if uid is null then
    raise exception 'Bitte melde dich zuerst an';
  end if;
  -- Sperrt das Profil: Tipps eines Nutzers laufen nacheinander, das Guthaben kann nicht doppelt verwendet werden
  perform 1 from public.profiles where id = uid for update;
  if not found then
    raise exception 'Bitte lege zuerst dein Profil an';
  end if;
  if p_side is null or p_side not in ('home', 'guest') then
    raise exception 'Bitte wähle ein Team';
  end if;
  select * into s from public.settings where id = 1;
  if p_stake is null or p_stake < s.min_stake then
    raise exception 'Der Mindesteinsatz ist % Coins', s.min_stake;
  end if;

  select rg.id, rg.removed_at, r.opens_at, m.kickoff_at, m.kickoff_time_set, m.status
    into g
    from public.round_games rg
    join public.rounds r  on r.id = rg.round_id
    join public.matches m on m.match_id = rg.match_id
   where rg.id = p_round_game_id;
  if not found or g.removed_at is not null then
    raise exception 'Dieses Spiel steht nicht (mehr) zur Wahl';
  end if;
  if now() < g.opens_at then
    raise exception 'Getippt werden kann ab Montag der Spielwoche';
  end if;
  if not g.kickoff_time_set or g.kickoff_at <= now() then
    raise exception 'Wettschluss: Das Spiel hat schon begonnen';
  end if;
  if g.status <> 'scheduled' then
    raise exception 'Dieses Spiel findet nicht statt';
  end if;

  select * into b from public.bets where user_id = uid and round_game_id = p_round_game_id;
  bal  := public._balance(uid);
  diff := p_stake - coalesce(b.stake, 0);
  if diff > bal then
    raise exception 'Nicht genug Coins: Du hast % verfügbar', bal + coalesce(b.stake, 0);
  end if;

  if b.id is null then
    insert into public.bets (user_id, round_game_id, side, stake)
    values (uid, p_round_game_id, p_side, p_stake)
    returning * into b;
  else
    update public.bets set side = p_side, stake = p_stake, updated_at = now() where id = b.id returning * into b;
  end if;
  if diff <> 0 then
    insert into public.ledger (user_id, amount, reason, bet_id, note)
    values (uid, -diff, 'bet', b.id, case when diff > 0 then 'Einsatz' else 'Einsatz verringert' end);
  end if;
  return jsonb_build_object('ok', true, 'bet_id', b.id, 'balance', bal - diff);
end;
$$;

create or replace function public.cancel_bet(p_round_game_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  b   public.bets;
begin
  if uid is null then
    raise exception 'Bitte melde dich zuerst an';
  end if;
  perform 1 from public.profiles where id = uid for update;
  select * into b from public.bets where user_id = uid and round_game_id = p_round_game_id and status = 'open';
  if b.id is null then
    raise exception 'Kein offener Tipp auf dieses Spiel';
  end if;
  if (select m.kickoff_at from public.round_games rg join public.matches m on m.match_id = rg.match_id where rg.id = p_round_game_id) <= now() then
    raise exception 'Wettschluss: Das Spiel hat schon begonnen';
  end if;
  delete from public.bets where id = b.id;
  insert into public.ledger (user_id, amount, reason, note) values (uid, b.stake, 'refund', 'Tipp zurückgezogen');
  return jsonb_build_object('ok', true, 'balance', public._balance(uid));
end;
$$;

-- ---------------------------------------------------------------- Töpfe (nur Summen, keine Namen)
create or replace function public.round_pools(p_round_id bigint)
returns table (round_game_id bigint, stake_home integer, stake_guest integer, tips integer)
language sql
stable
security definer
set search_path = ''
as $$
  select rg.id,
         coalesce(sum(b.stake) filter (where b.side = 'home'  and b.status <> 'refunded'), 0)::int,
         coalesce(sum(b.stake) filter (where b.side = 'guest' and b.status <> 'refunded'), 0)::int,
         count(b.id) filter (where b.status <> 'refunded')::int
    from public.round_games rg
    left join public.bets b on b.round_game_id = rg.id
   where rg.round_id = p_round_id and rg.removed_at is null
   group by rg.id;
$$;

-- ---------------------------------------------------------------- Einsätze zählen & erstatten (ersetzt Platzhalter aus Etappe 2)
create or replace function public.round_game_bets(p_round_game_id bigint, out bets integer, out coins integer)
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int, coalesce(sum(stake), 0)::int
    from public.bets where round_game_id = p_round_game_id and status = 'open';
$$;

create or replace function public.refund_round_game(p_round_game_id bigint, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.ledger (user_id, amount, reason, bet_id, note)
  select user_id, stake, 'refund', id, p_reason
    from public.bets where round_game_id = p_round_game_id and status = 'open';
  update public.bets
     set status = 'refunded', payout = stake, refund_reason = p_reason, settled_at = now()
   where round_game_id = p_round_game_id and status = 'open';
end;
$$;

-- ---------------------------------------------------------------- Abrechnung
-- Quote(X) = (alle Einsätze + 2·S) / (Einsätze auf X + S), Auszahlung = floor(Einsatz × Quote).
-- Ändert sich ein Ergebnis nachträglich, wird die alte Abrechnung storniert und neu gebucht.
create or replace function public.settle_round_game(p_round_game_id bigint)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  g        record;
  s        public.settings;
  winner   text;
  t_home   integer;
  t_guest  integer;
  q        numeric;
begin
  select rg.id, rg.settled_result, m.status, m.result_home, m.result_guest
    into g
    from public.round_games rg
    join public.matches m on m.match_id = rg.match_id
   where rg.id = p_round_game_id
     for update of rg;
  if not found then
    return null;
  end if;

  if g.status = 'cancelled' then
    winner := 'void';
  elsif g.status = 'finished' and g.result_home is not null and g.result_guest is not null then
    winner := case
      when g.result_home > g.result_guest then 'home'
      when g.result_guest > g.result_home then 'guest'
      else 'void'
    end;
  else
    return null; -- noch kein Ergebnis
  end if;

  if g.settled_result is not distinct from winner then
    return winner; -- schon so abgerechnet
  end if;

  -- Frühere Abrechnung rückgängig machen (Ergebniskorrektur)
  if g.settled_result is not null then
    insert into public.ledger (user_id, amount, reason, bet_id, note)
    select user_id, -payout, 'correction', id, 'Ergebnis korrigiert'
      from public.bets
     where round_game_id = p_round_game_id and status in ('won', 'refunded') and coalesce(payout, 0) > 0;
    update public.bets
       set status = 'open', payout = null, refund_reason = null, settled_at = null
     where round_game_id = p_round_game_id and status in ('won', 'lost', 'refunded');
  end if;

  if winner = 'void' then
    perform public.refund_round_game(p_round_game_id, case when g.status = 'cancelled' then 'Spiel abgesagt' else 'Kein Sieger' end);
  else
    select * into s from public.settings where id = 1;
    select coalesce(sum(stake) filter (where side = 'home'), 0), coalesce(sum(stake) filter (where side = 'guest'), 0)
      into t_home, t_guest
      from public.bets where round_game_id = p_round_game_id and status = 'open';
    q := (t_home + t_guest + 2 * s.house_seed)::numeric
         / ((case when winner = 'home' then t_home else t_guest end) + s.house_seed);
    update public.bets
       set status = case when side = winner then 'won' else 'lost' end,
           payout = case when side = winner then floor(stake * q)::int else 0 end,
           settled_at = now()
     where round_game_id = p_round_game_id and status = 'open';
    insert into public.ledger (user_id, amount, reason, bet_id, note)
    select user_id, payout, 'payout', id, 'Gewinn'
      from public.bets where round_game_id = p_round_game_id and status = 'won' and payout > 0;
  end if;

  update public.round_games set settled_result = winner, settled_at = now() where id = p_round_game_id;
  return winner;
end;
$$;

-- Alle fälligen Rundenspiele abrechnen (ruft der Sync nach jedem Lauf auf)
create or replace function public.settle_due()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select rg.id
      from public.round_games rg
      join public.matches m on m.match_id = rg.match_id
     where rg.removed_at is null
       and (
         (m.status = 'cancelled' and rg.settled_result is distinct from 'void')
         or (m.status = 'finished' and rg.settled_result is distinct from case
               when m.result_home > m.result_guest then 'home'
               when m.result_guest > m.result_home then 'guest'
               else 'void' end)
       )
  loop
    perform public.settle_round_game(r.id);
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- ---------------------------------------------------------------- Wochengeld (Montag 00:05)
create or replace function public.weekly_allowance()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  s   public.settings;
  ws  timestamptz := public.berlin_week_start();
  p   record;
  bal integer;
  n   integer := 0;
begin
  select * into s from public.settings where id = 1;
  for p in select id from public.profiles loop
    if not exists (select 1 from public.ledger where user_id = p.id and reason = 'weekly' and created_at >= ws) then
      insert into public.ledger (user_id, amount, reason, note) values (p.id, s.weekly_coins, 'weekly', 'Wochengeld');
      bal := public._balance(p.id);
      if bal < s.floor_coins then
        insert into public.ledger (user_id, amount, reason, note)
        values (p.id, s.floor_coins - bal, 'floor', 'Auffüllung auf das Mindestguthaben');
      end if;
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;

-- ---------------------------------------------------------------- Rangliste
create or replace function public.leaderboard()
returns table (nickname text, coins integer, week integer, is_me boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.nickname,
         coalesce(sum(l.amount), 0)::int,
         coalesce(sum(l.amount) filter (
           where l.created_at >= public.berlin_week_start() and l.reason in ('bet', 'payout', 'refund', 'correction')
         ), 0)::int,
         p.id = auth.uid()
    from public.profiles p
    left join public.ledger l on l.user_id = p.id
   group by p.id
   order by 2 desc, lower(p.nickname);
$$;

-- ---------------------------------------------------------------- Einladungscodes (Admin)
create or replace function public.admin_create_invite(p_uses integer default 10, p_note text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  if not public.is_admin() then
    raise exception 'Kein Admin-Zugang' using errcode = '42501';
  end if;
  if p_uses is null or p_uses < 1 or p_uses > 100 then
    raise exception 'Ein Code gilt für 1 bis 100 Personen';
  end if;
  loop
    v_code := 'TIP-' || upper(encode(extensions.gen_random_bytes(3), 'hex'));
    exit when not exists (select 1 from public.invite_codes where code = v_code);
  end loop;
  insert into public.invite_codes (code, uses_left, note, created_by) values (v_code, p_uses, nullif(btrim(p_note), ''), auth.uid());
  return v_code;
end;
$$;

create or replace function public.admin_disable_invite(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Kein Admin-Zugang' using errcode = '42501';
  end if;
  update public.invite_codes set uses_left = 0 where code = p_code;
end;
$$;

-- ---------------------------------------------------------------- Views für die App
-- Eigene Tipps mit Spiel (auch für Spiele, die später aus der Runde genommen wurden)
create view public.my_bets_view
with (security_invoker = true) as
select
  b.id, b.round_game_id, b.side, b.stake, b.status, b.payout, b.refund_reason, b.created_at, b.settled_at,
  rg.round_id, r.weekend_start, rg.removed_at,
  m.match_id, m.kickoff_at, m.status as match_status, m.result_home, m.result_guest, m.our_side,
  l.class_name, l.name as league_name,
  h.name as home_name, h.short_name as home_short,
  g.name as guest_name, g.short_name as guest_short
from public.bets b
join public.round_games rg on rg.id = b.round_game_id
join public.rounds r       on r.id = rg.round_id
join public.matches m      on m.match_id = rg.match_id
join public.leagues l      on l.liga_id = m.liga_id
join public.teams h        on h.team_permanent_id = m.home_team_id
join public.teams g        on g.team_permanent_id = m.guest_team_id
where b.user_id = (select auth.uid());

-- Tipps aller ab Anwurf (RLS auf bets blendet die anderen vorher aus)
create view public.public_bets_view
with (security_invoker = true) as
select b.round_game_id, p.nickname, b.side, b.stake, b.status, b.payout, b.user_id = (select auth.uid()) as is_me
from public.bets b
join public.profiles p on p.id = b.user_id;

grant select on public.my_bets_view, public.public_bets_view to authenticated;

-- ---------------------------------------------------------------- Ausführungsrechte
revoke all on function public._balance(uuid)                     from public, anon, authenticated;
revoke all on function public.my_balance()                       from public, anon;
revoke all on function public.redeem_invite(text, text)          from public, anon;
revoke all on function public.place_bet(bigint, text, integer)   from public, anon;
revoke all on function public.cancel_bet(bigint)                 from public, anon;
revoke all on function public.settle_round_game(bigint)          from public, anon, authenticated;
revoke all on function public.settle_due()                       from public, anon, authenticated;
revoke all on function public.weekly_allowance()                 from public, anon, authenticated;
revoke all on function public.leaderboard()                      from public, anon;
revoke all on function public.admin_create_invite(integer, text) from public, anon;
revoke all on function public.admin_disable_invite(text)         from public, anon;

grant execute on function public.my_balance()                       to authenticated;
grant execute on function public.redeem_invite(text, text)          to authenticated;
grant execute on function public.place_bet(bigint, text, integer)   to authenticated;
grant execute on function public.cancel_bet(bigint)                 to authenticated;
grant execute on function public.leaderboard()                      to authenticated;
grant execute on function public.admin_create_invite(integer, text) to authenticated;
grant execute on function public.admin_disable_invite(text)         to authenticated;
grant execute on function public.round_pools(bigint)                to anon, authenticated;
grant execute on function public.settle_due()                       to service_role;
grant execute on function public.settle_round_game(bigint)          to service_role;
grant execute on function public.weekly_allowance()                 to service_role;

-- ---------------------------------------------------------------- Cron: Wochengeld Montag 00:05 (Berlin, Winterzeit; im Sommer 01:05)
select cron.schedule('tippoff-wochengeld', '5 23 * * 0', 'select public.weekly_allowance()');
