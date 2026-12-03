-- Rollback-Test für die Etappe-4-Funktionen gegen die echte Datenbank.
-- Läuft komplett in einer Transaktion und bricht am Ende absichtlich mit
-- „ROLLBACK-TEST OK …“ ab, damit nichts davon gespeichert wird.
-- Jede andere Fehlermeldung bedeutet: Test fehlgeschlagen.
--
-- Ablauf (als erster Admin, der ein Profil hat):
--   Tipp abgeben → Ergebnis eintragen (Gewinn) → Ergebnis korrigieren (verloren)
--   → Spiel annullieren (Erstattung) → späteres Ergebnis ändert nichts mehr
--   → eigene Einstellungen → Admin-Einstellungen inkl. Absender → Testnachricht
--   → Nicht-Admins und anon werden abgewiesen.
do $test$
declare
  v_admin  uuid;
  v_rg     bigint;
  v_match  bigint;
  v_seed   integer;
  v_bal0   integer;
  v_expect integer;
  v_bet    record;
  v_view   record;
  v_s      record;
begin
  select a.user_id into v_admin
    from public.admins a join public.profiles p on p.id = a.user_id
   order by a.created_at limit 1;
  assert v_admin is not null, 'kein Admin mit Profil gefunden';

  -- ein Rundenspiel einer geöffneten Runde, noch nicht angepfiffen
  select g.round_game_id, g.match_id into v_rg, v_match
    from public.round_games_view g join public.rounds_view r on r.id = g.round_id
   where r.phase = 'open' and not g.kicked_off and g.kickoff_time_set
   order by g.kickoff_at limit 1;
  assert v_rg is not null, 'kein tippbares Rundenspiel gefunden';
  select house_seed into v_seed from public.settings where id = 1;

  -- als Admin angemeldet
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  v_bal0 := public.my_balance();
  perform public.place_bet(v_rg, 'home', 100);
  assert public.my_balance() = v_bal0 - 100, 'Einsatz wurde nicht abgebucht';

  -- Anwurf in die Vergangenheit legen (nur in diesem Test)
  execute 'reset role';
  update public.matches set kickoff_at = now() - interval '3 hours' where match_id = v_match;
  execute 'set local role authenticated';

  -- 1) Heimsieg von Hand: Tipp gewinnt
  perform public.admin_set_result(v_match, 80, 70);
  select status, payout into v_bet from public.bets where round_game_id = v_rg and user_id = v_admin;
  v_expect := floor(100 * (100 + 2 * v_seed)::numeric / (100 + v_seed))::int;
  assert v_bet.status = 'won', 'Tipp sollte gewonnen sein, ist ' || v_bet.status;
  assert v_bet.payout = v_expect, format('Auszahlung %s statt %s', v_bet.payout, v_expect);
  assert public.my_balance() = v_bal0 - 100 + v_expect, 'Gewinn nicht gutgeschrieben';
  assert exists (select 1 from public.matches where match_id = v_match and result_manual), 'result_manual fehlt';
  if (select notify_results from public.profiles where id = v_admin) then
    assert exists (select 1 from public.notifications where user_id = v_admin and kind = 'result' and ref like 'result:%:home'),
      'keine Gewinn-Benachrichtigung';
  end if;

  -- 2) Korrektur auf Gastsieg: Gewinn wird zurückgebucht
  perform public.admin_set_result(v_match, 70, 80);
  select status, payout into v_bet from public.bets where round_game_id = v_rg and user_id = v_admin;
  assert v_bet.status = 'lost', 'Tipp sollte nach Korrektur verloren sein, ist ' || v_bet.status;
  assert public.my_balance() = v_bal0 - 100, 'Korrektur falsch gebucht';

  -- 3) Annullieren: Einsatz zurück, Spiel als annulliert markiert
  perform public.admin_void_game(v_rg);
  select status, payout into v_bet from public.bets where round_game_id = v_rg and user_id = v_admin;
  assert v_bet.status = 'refunded', 'Tipp sollte erstattet sein, ist ' || v_bet.status;
  assert public.my_balance() = v_bal0, 'Erstattung falsch gebucht';
  select settled_result, admin_void into v_view from public.round_games_view where round_game_id = v_rg;
  assert v_view.admin_void and v_view.settled_result = 'void', 'View zeigt Annullierung nicht';

  -- 4) Späteres Ergebnis ändert an einem annullierten Spiel nichts
  perform public.admin_set_result(v_match, 90, 60);
  assert (select status from public.bets where round_game_id = v_rg and user_id = v_admin) = 'refunded',
    'annulliertes Spiel wurde neu abgerechnet';
  assert public.my_balance() = v_bal0, 'Saldo nach Annullierung verändert';

  -- 5) Eigene Einstellungen
  begin
    perform public.update_my_settings(p_nickname => 'x');
    raise exception 'zu kurzer Spitzname wurde angenommen';
  exception when others then
    if sqlerrm not like '%2 bis 20%' then raise; end if;
  end;
  perform public.update_my_settings(p_notify_deadline => true, p_email_fallback => false);
  assert (select notify_deadline and not email_fallback from public.profiles where id = v_admin), 'Schalter nicht gespeichert';

  -- 6) Admin-Einstellungen inkl. Absender
  perform public.admin_update_settings(p_mail_from => 'Tippoff <tippoff@example.com>', p_floor_coins => 60);
  select mail_from, floor_coins, house_seed into v_s from public.settings where id = 1;
  assert v_s.mail_from = 'Tippoff <tippoff@example.com>' and v_s.floor_coins = 60, 'Absender/Auffüllung nicht gespeichert';
  perform public.admin_update_settings(p_house_seed => v_seed + 20);
  assert (select mail_from from public.settings where id = 1) = 'Tippoff <tippoff@example.com>', 'Absender ging verloren';
  perform public.admin_update_settings(p_mail_from => 'tippoff@example.com');
  perform public.admin_update_settings(p_mail_from => '');
  assert (select mail_from is null from public.settings where id = 1), 'Absender ließ sich nicht leeren';
  begin
    perform public.admin_update_settings(p_mail_from => 'keine-adresse');
    raise exception 'ungültige Absenderadresse wurde angenommen';
  exception when others then
    if sqlerrm not like '%Absenderadresse%' then raise; end if;
  end;
  begin
    perform public.admin_update_settings(p_games_per_round => 9::smallint);
    raise exception '9 Spiele pro Runde wurden angenommen';
  exception when check_violation then null;
  end;

  -- 7) Testnachricht landet im Postausgang
  perform public.send_test_notification();
  assert exists (select 1 from public.notifications where user_id = v_admin and kind = 'test' and sent_at is null),
    'Testnachricht fehlt im Postausgang';

  -- 8) Nicht-Admin und anon werden abgewiesen
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  begin
    perform public.admin_void_game(v_rg);
    raise exception 'Nicht-Admin durfte annullieren';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.admin_set_result(v_match, 1, 2);
    raise exception 'Nicht-Admin durfte ein Ergebnis eintragen';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.admin_update_settings(p_house_seed => 1);
    raise exception 'Nicht-Admin durfte Einstellungen ändern';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';
  execute 'set local role anon';
  begin
    perform public.admin_update_settings(p_house_seed => 1);
    raise exception 'anon durfte Einstellungen ändern';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.update_my_settings(p_nickname => 'Hacker');
    raise exception 'anon durfte Einstellungen ändern';
  exception when insufficient_privilege then null;
  end;

  raise exception 'ROLLBACK-TEST OK (Spiel %, Auszahlung %, Saldo unverändert %)', v_match, v_expect, v_bal0;
end
$test$;
