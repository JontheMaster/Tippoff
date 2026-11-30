-- Etappe 1: Cron-Jobs für den TeamSL-Sync
-- pg_cron läuft in UTC. Fr–So alle 15 Minuten (Ergebnisse, Verlegungen am Spieltag), Mo–Do stündlich.
-- URL und Geheimnis kommen aus dem Vault (Namen 'project_url' und 'sync_secret'), nie aus dem Repo.

create or replace function public.trigger_sync()
returns bigint
language sql
security definer
set search_path = ''
as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'sync_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
$$;

revoke all on function public.trigger_sync() from public, anon, authenticated;
grant execute on function public.trigger_sync() to service_role;

select cron.schedule('tippoff-sync-wochenende', '*/15 * * * 5,6,0', 'select public.trigger_sync()');
select cron.schedule('tippoff-sync-werktags', '7 * * * 1-4', 'select public.trigger_sync()');

-- Alte Protokolle aufräumen (pg_net-Antworten und Sync-Läufe älter als 14 Tage)
select cron.schedule(
  'tippoff-aufraeumen',
  '30 3 * * *',
  $$ delete from public.sync_runs where started_at < now() - interval '14 days';
     delete from cron.job_run_details where end_time < now() - interval '14 days'; $$
);
