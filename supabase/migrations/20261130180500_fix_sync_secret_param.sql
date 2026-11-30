-- Fix: vault.decrypted_secrets hat selbst eine Spalte „secret“ (verschlüsselt).
-- Ohne Qualifizierung hat der Vergleich diese Spalte statt des Parameters genommen und war immer falsch.
create or replace function public.sync_secret_ok(secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets s
    where s.name = 'sync_secret' and s.decrypted_secret = sync_secret_ok.secret
  );
$$;

revoke all on function public.sync_secret_ok(text) from public, anon, authenticated;
grant execute on function public.sync_secret_ok(text) to service_role;
