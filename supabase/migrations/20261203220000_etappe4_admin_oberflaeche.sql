-- Etappe 4 (Teil 2): Ergänzungen für die Admin-Oberfläche.
-- - admin_update_settings kann jetzt auch Auffüll-Grenze und Absenderadresse für E-Mails setzen
-- - round_games_view zeigt, ob ein Spiel abgerechnet bzw. vom Admin annulliert wurde

-- ---------------------------------------------------------------- Einstellungen
drop function public.admin_update_settings(smallint, integer, integer, integer, integer, smallint);

create function public.admin_update_settings(
  p_games_per_round smallint default null,
  p_house_seed integer default null,
  p_start_coins integer default null,
  p_weekly_coins integer default null,
  p_min_stake integer default null,
  p_reminder_hour smallint default null,
  p_floor_coins integer default null,
  p_mail_from text default null -- '' setzt die Absenderadresse zurück (kein E-Mail-Versand)
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mail text := nullif(btrim(p_mail_from), '');
begin
  if not public.is_admin() then
    raise exception 'Kein Admin-Zugang' using errcode = '42501';
  end if;
  -- „name@domain.tld“ oder „Name <name@domain.tld>“
  if v_mail is not null
     and v_mail !~ '^[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+$'
     and v_mail !~ '^[^<>@]{1,60}<[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+>$' then
    raise exception 'Die Absenderadresse sieht nicht gültig aus (z. B. Tippoff <tippoff@example.com>)';
  end if;
  update public.settings
     set games_per_round = coalesce(p_games_per_round, games_per_round),
         house_seed      = coalesce(p_house_seed, house_seed),
         start_coins     = coalesce(p_start_coins, start_coins),
         weekly_coins    = coalesce(p_weekly_coins, weekly_coins),
         min_stake       = coalesce(p_min_stake, min_stake),
         reminder_hour   = coalesce(p_reminder_hour, reminder_hour),
         floor_coins     = coalesce(p_floor_coins, floor_coins),
         mail_from       = case when p_mail_from is null then mail_from else v_mail end,
         updated_at      = now()
   where id = 1;
end;
$$;

revoke all on function public.admin_update_settings(smallint, integer, integer, integer, integer, smallint, integer, text) from public, anon;
grant execute on function public.admin_update_settings(smallint, integer, integer, integer, integer, smallint, integer, text) to authenticated;

-- ---------------------------------------------------------------- Rundenspiele: Abrechnungsstand
create or replace view public.round_games_view
with (security_invoker = true) as
select rg.id as round_game_id,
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
       l.name as league_name,
       l.class_name,
       l.ak,
       h.name as home_name,
       h.short_name as home_short,
       g.name as guest_name,
       g.short_name as guest_short,
       m.venue,
       rg.settled_result,
       rg.admin_void
  from public.round_games rg
  join public.rounds r on r.id = rg.round_id
  join public.matches m on m.match_id = rg.match_id
  join public.leagues l on l.liga_id = m.liga_id
  join public.teams h on h.team_permanent_id = m.home_team_id
  join public.teams g on g.team_permanent_id = m.guest_team_id
 where rg.removed_at is null;
