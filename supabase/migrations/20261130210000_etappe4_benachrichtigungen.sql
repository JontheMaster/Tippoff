-- Etappe 4: Benachrichtigungen (Web Push, E-Mail-Ersatz), Einstellungen, Admin-Ergebnisse.
-- Nachrichten landen im Postausgang `notifications`; die Edge Function „notify“ verschickt sie.

-- ---------------------------------------------------------------- Einstellungen
alter table public.profiles
  add column remind_thursday boolean not null default true,  -- Donnerstag 18 Uhr, wenn Tipps fehlen
  add column notify_results  boolean not null default true,  -- Gewinn/Verlust/Erstattung
  add column notify_deadline boolean not null default false, -- 1 Stunde vor Anwurf, wenn kein Tipp
  add column email_fallback  boolean not null default true;  -- E-Mail, wenn kein Push möglich ist

alter table public.settings
  add column vapid_public_key text,
  add column reminder_hour smallint not null default 18 check (reminder_hour between 0 and 23),
  add column mail_from text; -- z. B. 'Tippoff <tipps@…>', erst setzen, wenn die Absender-Domain verifiziert ist

alter table public.matches add column result_manual boolean not null default false;
alter table public.round_games add column admin_void boolean not null default false;

-- ---------------------------------------------------------------- Push-Abos & Postausgang
create table public.push_subscriptions (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  endpoint      text not null unique,
  p256dh        text not null,
  auth          text not null,
  user_agent    text,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

create table public.notifications (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        text not null check (kind in ('thursday', 'deadline', 'result', 'refund', 'test')),
  ref         text,
  title       text not null,
  body        text not null,
  url         text not null default '/',
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  channel     text check (channel in ('push', 'email', 'none')),
  attempts    smallint not null default 0,
  error       text
);
create unique index notifications_dedupe_uq on public.notifications (user_id, kind, ref) where ref is not null;
create index notifications_pending_idx on public.notifications (created_at) where sent_at is null;

alter table public.push_subscriptions enable row level security;
alter table public.notifications      enable row level security;
create policy "Eigene Push-Abos" on public.push_subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy "Eigene Benachrichtigungen" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete, truncate on public.push_subscriptions, public.notifications from anon, authenticated;

-- ---------------------------------------------------------------- Hilfsfunktionen
-- „Herren 1 vs. TB Erlangen“, „U16m2 bei TV Lauf“, „Herren 2 vs. Herren 3“
create or replace function public._game_label(p_match_id bigint)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case m.our_side
           when 'both'  then coalesce(h.short_name, h.name) || ' vs. ' || coalesce(g.short_name, g.name)
           when 'home'  then coalesce(h.short_name, h.name) || ' vs. ' || g.name
           else coalesce(g.short_name, g.name) || ' bei ' || h.name
         end
    from public.matches m
    join public.teams h on h.team_permanent_id = m.home_team_id
    join public.teams g on g.team_permanent_id = m.guest_team_id
   where m.match_id = p_match_id;
$$;

create or replace function public._enqueue(p_user uuid, p_kind text, p_ref text, p_title text, p_body text, p_url text default '/')
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, kind, ref, title, body, url)
  values (p_user, p_kind, p_ref, p_title, p_body, p_url)
  on conflict (user_id, kind, ref) where ref is not null do nothing;
$$;

create or replace function public.trigger_notify()
returns bigint
language sql
security definer
set search_path = ''
as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/notify',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'sync_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$$;

-- ---------------------------------------------------------------- Erstattung & Abrechnung (jetzt mit Benachrichtigung)
create or replace function public.refund_round_game(p_round_game_id bigint, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b record;
  v_label text;
begin
  select public._game_label(rg.match_id) into v_label from public.round_games rg where rg.id = p_round_game_id;
  for b in
    select bt.id, bt.user_id, bt.stake, p.notify_results
      from public.bets bt join public.profiles p on p.id = bt.user_id
     where bt.round_game_id = p_round_game_id and bt.status = 'open'
  loop
    insert into public.ledger (user_id, amount, reason, bet_id, note) values (b.user_id, b.stake, 'refund', b.id, p_reason);
    if b.notify_results then
      perform public._enqueue(b.user_id, 'refund', 'refund:' || b.id || ':' || extract(epoch from now())::bigint,
        'Einsatz erstattet', coalesce(v_label, 'Dein Spiel') || ': ' || p_reason || '. Deine ' || b.stake || ' Coins sind zurück.', '/wetten');
    end if;
  end loop;
  update public.bets
     set status = 'refunded', payout = stake, refund_reason = p_reason, settled_at = now()
   where round_game_id = p_round_game_id and status = 'open';
end;
$$;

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
  b        record;
  v_label  text;
  v_score  text;
begin
  select rg.id, rg.match_id, rg.settled_result, rg.admin_void, m.status, m.result_home, m.result_guest
    into g
    from public.round_games rg
    join public.matches m on m.match_id = rg.match_id
   where rg.id = p_round_game_id
     for update of rg;
  if not found or g.admin_void then
    return null; -- vom Admin annulliert: bleibt erstattet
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
    return null;
  end if;

  if g.settled_result is not distinct from winner then
    return winner;
  end if;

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

    -- Benachrichtigungen
    v_label := public._game_label(g.match_id);
    v_score := g.result_home || ':' || g.result_guest;
    for b in
      select bt.id, bt.user_id, bt.stake, bt.payout, bt.status
        from public.bets bt join public.profiles p on p.id = bt.user_id
       where bt.round_game_id = p_round_game_id and bt.status in ('won', 'lost') and p.notify_results
    loop
      if b.status = 'won' then
        perform public._enqueue(b.user_id, 'result', 'result:' || b.id || ':' || winner,
          'Gewonnen! +' || (b.payout - b.stake) || ' Coins',
          v_label || ' ' || v_score || '. Du bekommst ' || b.payout || ' Coins.', '/wetten');
      else
        perform public._enqueue(b.user_id, 'result', 'result:' || b.id || ':' || winner,
          'Leider daneben',
          v_label || ' ' || v_score || '. Dein Einsatz von ' || b.stake || ' Coins ist weg.', '/wetten');
      end if;
    end loop;
  end if;

  update public.round_games set settled_result = winner, settled_at = now() where id = p_round_game_id;
  return winner;
end;
$$;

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
       and not rg.admin_void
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

-- ---------------------------------------------------------------- Erinnerungen einplanen
-- Laufende Runde: Wochenende ab heute (bzw. dieses Wochenende), schon geöffnet
create or replace function public._current_round()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select r.id from public.rounds r
   where r.opens_at <= now()
     and r.weekend_start >= ((now() at time zone 'Europe/Berlin')::date - 2)
   order by r.weekend_start
   limit 1;
$$;

create or replace function public.queue_thursday_reminders(p_force boolean default false)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  local_now timestamp := now() at time zone 'Europe/Berlin';
  v_round   bigint;
  v_hour    smallint;
  p         record;
  total     integer;
  missing   integer;
  n         integer := 0;
begin
  select reminder_hour into v_hour from public.settings where id = 1;
  if not p_force and (extract(isodow from local_now) <> 4 or extract(hour from local_now) <> v_hour) then
    return 0;
  end if;
  v_round := public._current_round();
  if v_round is null then
    return 0;
  end if;
  select count(*) into total
    from public.round_games rg join public.matches m on m.match_id = rg.match_id
   where rg.round_id = v_round and rg.removed_at is null and m.status = 'scheduled'
     and m.kickoff_time_set and m.kickoff_at > now();
  if total = 0 then
    return 0;
  end if;

  for p in select id from public.profiles where remind_thursday loop
    select count(*) into missing
      from public.round_games rg join public.matches m on m.match_id = rg.match_id
     where rg.round_id = v_round and rg.removed_at is null and m.status = 'scheduled'
       and m.kickoff_time_set and m.kickoff_at > now()
       and not exists (select 1 from public.bets b where b.round_game_id = rg.id and b.user_id = p.id and b.status = 'open');
    if missing > 0 then
      perform public._enqueue(p.id, 'thursday', 'round:' || v_round,
        'Wochenende! Noch ' || missing || ' von ' || total || ' Spielen offen',
        'Tipp jetzt, Wettschluss ist jeweils der Anwurf.', '/');
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;

create or replace function public.queue_deadline_reminders()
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
    select rg.id as rg_id, rg.match_id, m.kickoff_at, p.id as user_id
      from public.round_games rg
      join public.rounds rd on rd.id = rg.round_id
      join public.matches m on m.match_id = rg.match_id
      cross join public.profiles p
     where rg.removed_at is null and m.status = 'scheduled' and m.kickoff_time_set
       and rd.opens_at <= now()
       and m.kickoff_at between now() + interval '45 minutes' and now() + interval '75 minutes'
       and p.notify_deadline
       and not exists (select 1 from public.bets b where b.round_game_id = rg.id and b.user_id = p.id and b.status = 'open')
  loop
    perform public._enqueue(r.user_id, 'deadline', 'rg:' || r.rg_id,
      'Wettschluss in einer Stunde',
      public._game_label(r.match_id) || ' um ' || to_char(r.kickoff_at at time zone 'Europe/Berlin', 'HH24:MI') || ' Uhr. Du hast noch nicht getippt.', '/');
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- ---------------------------------------------------------------- Für die Edge Function „notify“ (nur service_role)
create or replace function public.notification_batch(p_limit integer default 100)
returns table (
  id bigint, user_id uuid, title text, body text, url text, kind text,
  email text, email_fallback boolean, subscriptions jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, n.user_id, n.title, n.body, n.url, n.kind,
         u.email::text, p.email_fallback,
         coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
                     from public.push_subscriptions s where s.user_id = n.user_id), '[]'::jsonb)
    from public.notifications n
    join public.profiles p on p.id = n.user_id
    join auth.users u on u.id = n.user_id
   where n.sent_at is null and n.attempts < 3 and n.created_at > now() - interval '2 days'
   order by n.created_at
   limit p_limit;
$$;

create or replace function public.notification_done(p_id bigint, p_channel text, p_error text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notifications
     set attempts = attempts + 1,
         sent_at = case when p_channel in ('push', 'email', 'none') then now() else sent_at end,
         channel = case when p_channel in ('push', 'email', 'none') then p_channel else channel end,
         error = p_error
   where id = p_id;
$$;

create or replace function public.push_subscription_gone(p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_subscriptions where endpoint = p_endpoint;
$$;

create or replace function public.push_subscription_used(p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.push_subscriptions set last_used_at = now() where endpoint = p_endpoint;
$$;

-- VAPID-Schlüssel: öffentlicher Teil in settings, privater nur im Vault. Wird beim ersten Lauf erzeugt.
create or replace function public.store_vapid_keys(p_public text, p_private_jwk text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from vault.secrets where name = 'vapid_private_jwk') then
    return false;
  end if;
  perform vault.create_secret(p_private_jwk, 'vapid_private_jwk', 'Privater VAPID-Schlüssel für Web Push');
  update public.settings set vapid_public_key = p_public where id = 1;
  return true;
end;
$$;

create or replace function public.notify_secrets()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'vapid_public', (select vapid_public_key from public.settings where id = 1),
    'vapid_private_jwk', (select decrypted_secret from vault.decrypted_secrets where name = 'vapid_private_jwk'),
    'resend_api_key', (select decrypted_secret from vault.decrypted_secrets where name = 'resend_api_key'),
    'mail_from', (select mail_from from public.settings where id = 1)
  );
$$;

-- ---------------------------------------------------------------- Für die App (angemeldete Nutzer)
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'Bitte melde dich zuerst an';
  end if;
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 then
    raise exception 'Ungültiges Push-Abo';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent;
end;
$$;

create or replace function public.delete_push_subscription(p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

create or replace function public.update_my_settings(
  p_nickname text default null,
  p_remind_thursday boolean default null,
  p_notify_results boolean default null,
  p_notify_deadline boolean default null,
  p_email_fallback boolean default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nick text := btrim(p_nickname);
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'Bitte melde dich zuerst an';
  end if;
  if v_nick is not null then
    if char_length(v_nick) < 2 or char_length(v_nick) > 20 then
      raise exception 'Der Spitzname braucht 2 bis 20 Zeichen';
    end if;
    if exists (select 1 from public.profiles where lower(nickname) = lower(v_nick) and id <> auth.uid()) then
      raise exception 'Der Spitzname ist schon vergeben';
    end if;
  end if;
  update public.profiles
     set nickname        = coalesce(v_nick, nickname),
         remind_thursday = coalesce(p_remind_thursday, remind_thursday),
         notify_results  = coalesce(p_notify_results, notify_results),
         notify_deadline = coalesce(p_notify_deadline, notify_deadline),
         email_fallback  = coalesce(p_email_fallback, email_fallback)
   where id = auth.uid();
end;
$$;

-- Testnachricht an sich selbst (zum Ausprobieren auf dem Handy)
create or replace function public.send_test_notification()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'Bitte melde dich zuerst an';
  end if;
  perform public._enqueue(auth.uid(), 'test', 'test:' || extract(epoch from now())::bigint,
    'Tippoff funktioniert 🏀', 'So sehen deine Erinnerungen aus. Viel Glück am Wochenende!', '/');
  perform public.trigger_notify();
end;
$$;

-- ---------------------------------------------------------------- Admin: Ergebnisse, Annullieren, Einstellungen
create or replace function public.admin_set_result(p_match_id bigint, p_home integer, p_guest integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  if not public.is_admin() then
    raise exception 'Kein Admin-Zugang' using errcode = '42501';
  end if;
  if p_home is null or p_guest is null or p_home < 0 or p_guest < 0 or p_home > 300 or p_guest > 300 then
    raise exception 'Bitte ein gültiges Ergebnis eingeben';
  end if;
  if p_home = p_guest then
    raise exception 'Im Basketball gibt es kein Unentschieden';
  end if;
  update public.matches
     set result_home = p_home, result_guest = p_guest, status = 'finished', cancelled_reason = null, result_manual = true
   where match_id = p_match_id and kickoff_at <= now();
  if not found then
    raise exception 'Spiel nicht gefunden oder noch nicht angepfiffen';
  end if;
  for r in select id from public.round_games where match_id = p_match_id and removed_at is null and not admin_void loop
    perform public.settle_round_game(r.id);
  end loop;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_void_game(p_round_game_id bigint)
returns jsonb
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
  -- schon abgerechnete Gewinne zurückbuchen, dann alles erstatten
  if rg.settled_result is not null and rg.settled_result <> 'void' then
    insert into public.ledger (user_id, amount, reason, bet_id, note)
    select user_id, -payout, 'correction', id, 'Spiel annulliert'
      from public.bets where round_game_id = rg.id and status = 'won' and coalesce(payout, 0) > 0;
    update public.bets set status = 'open', payout = null, settled_at = null
     where round_game_id = rg.id and status in ('won', 'lost');
  end if;
  perform public.refund_round_game(rg.id, 'Spiel vom Admin annulliert');
  update public.round_games set admin_void = true, settled_result = 'void', settled_at = now() where id = rg.id;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_update_settings(
  p_games_per_round smallint default null,
  p_house_seed integer default null,
  p_start_coins integer default null,
  p_weekly_coins integer default null,
  p_min_stake integer default null,
  p_reminder_hour smallint default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Kein Admin-Zugang' using errcode = '42501';
  end if;
  update public.settings
     set games_per_round = coalesce(p_games_per_round, games_per_round),
         house_seed      = coalesce(p_house_seed, house_seed),
         start_coins     = coalesce(p_start_coins, start_coins),
         weekly_coins    = coalesce(p_weekly_coins, weekly_coins),
         min_stake       = coalesce(p_min_stake, min_stake),
         reminder_hour   = coalesce(p_reminder_hour, reminder_hour),
         updated_at      = now()
   where id = 1;
end;
$$;

-- Spiele aus Runden, die angepfiffen sind, aber noch kein Ergebnis haben (für den Admin)
create view public.results_missing_view
with (security_invoker = true) as
select rg.id as round_game_id, m.match_id, m.kickoff_at, m.our_side,
       h.name as home_name, h.short_name as home_short, g.name as guest_name, g.short_name as guest_short,
       l.class_name, l.name as league_name,
       (select count(*) from public.bets b where b.round_game_id = rg.id and b.status = 'open')::int as open_bets
  from public.round_games rg
  join public.matches m on m.match_id = rg.match_id
  join public.leagues l on l.liga_id = m.liga_id
  join public.teams h on h.team_permanent_id = m.home_team_id
  join public.teams g on g.team_permanent_id = m.guest_team_id
 where rg.removed_at is null and not rg.admin_void
   and m.status = 'scheduled' and m.kickoff_at < now() - interval '2 hours';
grant select on public.results_missing_view to authenticated;

-- ---------------------------------------------------------------- Rechte
revoke all on function public._game_label(bigint)                                       from public, anon, authenticated;
revoke all on function public._enqueue(uuid, text, text, text, text, text)               from public, anon, authenticated;
revoke all on function public.trigger_notify()                                           from public, anon, authenticated;
revoke all on function public._current_round()                                           from public, anon, authenticated;
revoke all on function public.queue_thursday_reminders(boolean)                          from public, anon, authenticated;
revoke all on function public.queue_deadline_reminders()                                 from public, anon, authenticated;
revoke all on function public.notification_batch(integer)                                from public, anon, authenticated;
revoke all on function public.notification_done(bigint, text, text)                      from public, anon, authenticated;
revoke all on function public.push_subscription_gone(text)                               from public, anon, authenticated;
revoke all on function public.push_subscription_used(text)                               from public, anon, authenticated;
revoke all on function public.store_vapid_keys(text, text)                               from public, anon, authenticated;
revoke all on function public.notify_secrets()                                           from public, anon, authenticated;
revoke all on function public.save_push_subscription(text, text, text, text)             from public, anon;
revoke all on function public.delete_push_subscription(text)                             from public, anon;
revoke all on function public.update_my_settings(text, boolean, boolean, boolean, boolean) from public, anon;
revoke all on function public.send_test_notification()                                   from public, anon;
revoke all on function public.admin_set_result(bigint, integer, integer)                 from public, anon;
revoke all on function public.admin_void_game(bigint)                                    from public, anon;
revoke all on function public.admin_update_settings(smallint, integer, integer, integer, integer, smallint) from public, anon;

grant execute on function public.queue_thursday_reminders(boolean)  to service_role;
grant execute on function public.queue_deadline_reminders()         to service_role;
grant execute on function public.notification_batch(integer)        to service_role;
grant execute on function public.notification_done(bigint, text, text) to service_role;
grant execute on function public.push_subscription_gone(text)       to service_role;
grant execute on function public.push_subscription_used(text)       to service_role;
grant execute on function public.store_vapid_keys(text, text)       to service_role;
grant execute on function public.notify_secrets()                   to service_role;
grant execute on function public.save_push_subscription(text, text, text, text)             to authenticated;
grant execute on function public.delete_push_subscription(text)                             to authenticated;
grant execute on function public.update_my_settings(text, boolean, boolean, boolean, boolean) to authenticated;
grant execute on function public.send_test_notification()                                   to authenticated;
grant execute on function public.admin_set_result(bigint, integer, integer)                 to authenticated;
grant execute on function public.admin_void_game(bigint)                                    to authenticated;
grant execute on function public.admin_update_settings(smallint, integer, integer, integer, integer, smallint) to authenticated;

-- ---------------------------------------------------------------- Cron: Postausgang alle 15 Minuten leeren
-- (plant dabei Donnerstags-Erinnerung und „Wettschluss in einer Stunde“ ein)
select cron.schedule('tippoff-notify', '*/15 * * * *', 'select public.trigger_notify()');
