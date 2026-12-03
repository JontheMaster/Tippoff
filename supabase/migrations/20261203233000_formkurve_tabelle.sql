-- Formkurve: match_forms() liefert zusätzlich die komplette Ligatabelle und die Team-IDs beider Teams,
-- damit die App die Tabelle zeigen und beide Teams darin hervorheben kann.
-- Teamnamen: aus teams (Vereinsspiele), sonst aus den Ligaergebnissen.
create or replace function public.match_forms(p_match_ids bigint[])
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(m.match_id::text, jsonb_build_object(
    'home_id', m.home_team_id,
    'guest_id', m.guest_team_id,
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
    ), '[]'::jsonb),
    'table', coalesce((
      select jsonb_agg(jsonb_build_object(
               'rank', lt.rank, 'team_id', lt.team_permanent_id, 'name', coalesce(tm.name, rn.name, 'Team'),
               'wins', lt.wins, 'losses', lt.losses)
             order by lt.rank, lt.team_permanent_id)
        from public.league_tables lt
        left join public.teams tm on tm.team_permanent_id = lt.team_permanent_id
        left join lateral (
          select case when r.home_team_id = lt.team_permanent_id then r.home_name else r.guest_name end as name
            from public.league_results r
           where r.liga_id = lt.liga_id
             and (r.home_team_id = lt.team_permanent_id or r.guest_team_id = lt.team_permanent_id)
           order by r.kickoff_date desc
           limit 1
        ) rn on true
       where lt.liga_id = m.liga_id
    ), '[]'::jsonb)
  )), '{}'::jsonb)
  from public.matches m
  where m.match_id = any (p_match_ids[1:20]);
$$;
