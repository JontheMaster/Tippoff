-- Formkurve: Ergebnisse aller Ligaspiele (auch zwischen fremden Vereinen) aus dem Ligaspielplan.
-- Der Sync füllt league_results für die Ligen der anstehenden, tippbaren Spiele (höchstens einmal pro Tag).
-- match_forms() liefert pro Spiel die letzten 5 Spiele beider Teams, Tabellenplatz und direkten Vergleich.

alter table public.leagues add column results_synced_at timestamptz;

create table public.league_results (
  match_id      bigint primary key,
  liga_id       integer not null references public.leagues (liga_id) on delete cascade,
  kickoff_date  date not null,
  home_team_id  bigint not null,
  home_name     text not null,
  guest_team_id bigint not null,
  guest_name    text not null,
  result_home   integer not null,
  result_guest  integer not null,
  synced_at     timestamptz not null default now()
);
create index league_results_home_idx  on public.league_results (liga_id, home_team_id, kickoff_date desc);
create index league_results_guest_idx on public.league_results (liga_id, guest_team_id, kickoff_date desc);

-- Öffentliche Spieldaten ohne Personendaten, wie matches und league_tables
alter table public.league_results enable row level security;
create policy "Spieldaten sind lesbar" on public.league_results for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.league_results from anon, authenticated;

-- Form eines Teams in einer Liga vor einem Stichtag: Tabellenplatz und letzte 5 Spiele (neueste zuerst)
create or replace function public.team_form(p_liga_id integer, p_team_id bigint, p_before date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'rank',   t.rank,
    'wins',   t.wins,
    'losses', t.losses,
    'last', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date', x.kickoff_date, 'opponent', x.opponent, 'home', x.is_home, 'for', x.pf, 'against', x.pa)
             order by x.kickoff_date desc, x.match_id desc)
        from (
          select r.match_id, r.kickoff_date,
                 r.home_team_id = p_team_id as is_home,
                 case when r.home_team_id = p_team_id then r.guest_name   else r.home_name    end as opponent,
                 case when r.home_team_id = p_team_id then r.result_home  else r.result_guest end as pf,
                 case when r.home_team_id = p_team_id then r.result_guest else r.result_home  end as pa
            from public.league_results r
           where r.liga_id = p_liga_id
             and r.kickoff_date < p_before
             and (r.home_team_id = p_team_id or r.guest_team_id = p_team_id)
           order by r.kickoff_date desc, r.match_id desc
           limit 5
        ) x
    ), '[]'::jsonb)
  )
  from (select 1) as one
  left join public.league_tables t on t.liga_id = p_liga_id and t.team_permanent_id = p_team_id;
$$;

-- Für mehrere Spiele auf einmal (Startseite): { "<match_id>": { home, guest, h2h } }
create or replace function public.match_forms(p_match_ids bigint[])
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(m.match_id::text, jsonb_build_object(
    'home',  public.team_form(m.liga_id, m.home_team_id, m.kickoff_date),
    'guest', public.team_form(m.liga_id, m.guest_team_id, m.kickoff_date),
    'h2h', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date', r.kickoff_date, 'home_id', r.home_team_id, 'home', r.home_name, 'guest', r.guest_name,
               'result_home', r.result_home, 'result_guest', r.result_guest)
             order by r.kickoff_date desc)
        from public.league_results r
       where r.liga_id = m.liga_id
         and r.kickoff_date < m.kickoff_date
         and ((r.home_team_id = m.home_team_id and r.guest_team_id = m.guest_team_id)
           or (r.home_team_id = m.guest_team_id and r.guest_team_id = m.home_team_id))
    ), '[]'::jsonb)
  )), '{}'::jsonb)
  from public.matches m
  where m.match_id = any (p_match_ids[1:20]);
$$;

grant execute on function public.team_form(integer, bigint, date) to anon, authenticated;
grant execute on function public.match_forms(bigint[])            to anon, authenticated;
