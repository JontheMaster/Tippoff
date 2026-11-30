-- Etappe 1: Spieldaten aus TeamSL
-- Ligen, Teams, Spiele, Tabellen und ein Protokoll der Sync-Läufe.
-- Geschrieben wird nur von der Edge Function "sync" (service_role). Lesen dürfen alle.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- ---------------------------------------------------------------- Ligen
create table public.leagues (
  liga_id      integer primary key,
  name         text not null,
  ak           text not null,                         -- U14, U16, …, Senioren
  gender       text not null check (gender in ('m', 'w', 'mix')),
  class_name   text,                                  -- skName, z. B. Bezirksoberliga
  level_name   text,                                  -- skEbeneName, z. B. Bezirk
  is_cup       boolean not null default false,        -- Pokal/Vorbereitung, für Hauptliga nachrangig
  has_table    boolean not null default true,
  season_id    integer,
  season_name  text,
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------- Teams
create table public.teams (
  team_permanent_id bigint primary key,               -- über Liga, Pokal und Saison stabil
  club_id           integer,
  name              text not null,
  is_ours           boolean not null default false,
  short_name        text,                             -- nur eigene Teams: „U16m1“, „Herren 1“
  main_liga_id      integer references public.leagues (liga_id),
  updated_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------- Spiele
create table public.matches (
  match_id          bigint primary key,
  liga_id           integer not null references public.leagues (liga_id),
  kickoff_date      date not null,                    -- lokales Datum (Europe/Berlin)
  kickoff_at        timestamptz not null,
  kickoff_time_set  boolean not null,                 -- false = Uhrzeit „00:00“, noch nicht angesetzt
  home_team_id      bigint not null references public.teams (team_permanent_id),
  guest_team_id     bigint not null references public.teams (team_permanent_id),
  our_side          text not null check (our_side in ('home', 'guest', 'both')),
  eligible          boolean not null,                 -- Altersklasse U14 bis Senioren
  status            text not null check (status in ('scheduled', 'finished', 'cancelled')),
  cancelled_reason  text check (cancelled_reason in ('abgesagt', 'verzicht')),
  result_home       integer,
  result_guest      integer,
  result_confirmed  boolean not null default false,
  venue             jsonb,                            -- {id, name, street, zip, city}
  venue_synced_at   timestamptz,
  synced_at         timestamptz not null default now(),
  created_at        timestamptz not null default now()
);

create index matches_kickoff_date_idx on public.matches (kickoff_date);
create index matches_upcoming_idx on public.matches (kickoff_date) where eligible and status = 'scheduled';
create index matches_liga_idx on public.matches (liga_id);
create index matches_home_idx on public.matches (home_team_id);
create index matches_guest_idx on public.matches (guest_team_id);
create index teams_main_liga_idx on public.teams (main_liga_id);

-- Verlegungen: alte und neue Ansetzung je Spiel
create table public.match_history (
  id              bigint generated always as identity primary key,
  match_id        bigint not null references public.matches (match_id) on delete cascade,
  old_kickoff_at  timestamptz,
  new_kickoff_at  timestamptz,
  old_venue_id    integer,
  new_venue_id    integer,
  changed_at      timestamptz not null default now()
);
create index match_history_match_idx on public.match_history (match_id);

-- ---------------------------------------------------------------- Tabellen
create table public.league_tables (
  liga_id            integer not null references public.leagues (liga_id) on delete cascade,
  team_permanent_id  bigint not null,
  rank               integer,
  games              integer,
  wins               integer,
  losses             integer,
  points_for         integer,
  points_against     integer,
  diff               integer,
  synced_at          timestamptz not null default now(),
  primary key (liga_id, team_permanent_id)
);

-- ---------------------------------------------------------------- Sync-Protokoll
create table public.sync_runs (
  id           bigint generated always as identity primary key,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  ok           boolean,
  matches      integer,
  venues       integer,
  tables       integer,
  error        text
);

-- ---------------------------------------------------------------- Rechte
alter table public.leagues        enable row level security;
alter table public.teams          enable row level security;
alter table public.matches        enable row level security;
alter table public.match_history  enable row level security;
alter table public.league_tables  enable row level security;
alter table public.sync_runs      enable row level security;

-- Die Daten sind öffentlich (stammen aus einer öffentlichen Schnittstelle, ohne Personendaten).
create policy "Spieldaten sind lesbar" on public.leagues       for select to anon, authenticated using (true);
create policy "Spieldaten sind lesbar" on public.teams         for select to anon, authenticated using (true);
create policy "Spieldaten sind lesbar" on public.matches       for select to anon, authenticated using (true);
create policy "Spieldaten sind lesbar" on public.league_tables for select to anon, authenticated using (true);
create policy "Sync-Status ist lesbar" on public.sync_runs     for select to anon, authenticated using (true);
-- match_history: keine Policy, nur service_role.

revoke insert, update, delete, truncate on
  public.leagues, public.teams, public.matches, public.match_history, public.league_tables, public.sync_runs
  from anon, authenticated;

-- ---------------------------------------------------------------- Kandidaten je Wochenende
-- Alle tippbaren Spiele (U14 bis Senioren, angesetzt, Fr–So) ab heute.
-- weekend_start = Freitag des jeweiligen Wochenendes.
create view public.weekend_candidates
with (security_invoker = true) as
select
  m.match_id,
  (m.kickoff_date - (extract(isodow from m.kickoff_date)::int - 5))::date as weekend_start,
  m.kickoff_date,
  m.kickoff_at,
  m.kickoff_time_set,
  m.our_side,
  l.liga_id,
  l.name        as league_name,
  l.class_name,
  l.ak,
  l.gender,
  m.home_team_id,
  h.name        as home_name,
  h.short_name  as home_short,
  m.guest_team_id,
  g.name        as guest_name,
  g.short_name  as guest_short,
  m.venue
from public.matches m
join public.leagues l on l.liga_id = m.liga_id
join public.teams h on h.team_permanent_id = m.home_team_id
join public.teams g on g.team_permanent_id = m.guest_team_id
where m.eligible
  and m.status = 'scheduled'
  and extract(isodow from m.kickoff_date) in (5, 6, 7)
  and m.kickoff_date >= (now() at time zone 'Europe/Berlin')::date;

grant select on public.weekend_candidates to anon, authenticated;

-- ---------------------------------------------------------------- Zugang für den Cron-Aufruf
-- Der Cron-Job schickt ein Geheimnis aus dem Vault mit. Die Edge Function prüft es hiermit.
-- Das Geheimnis selbst wird außerhalb der Migrationen angelegt (vault.create_secret, Name 'sync_secret').
create or replace function public.sync_secret_ok(secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'sync_secret' and decrypted_secret = secret
  );
$$;

revoke all on function public.sync_secret_ok(text) from public, anon, authenticated;
grant execute on function public.sync_secret_ok(text) to service_role;
