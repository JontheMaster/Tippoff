-- Rechte straffen (Supabase-Advisor):
-- - is_admin() braucht nur, wer angemeldet ist.
-- - round_game_bets() wird nur intern von den Admin-Funktionen aufgerufen.
-- Die admin_*-Funktionen bleiben für angemeldete Nutzer ausführbar; sie prüfen selbst is_admin().
revoke execute on function public.is_admin() from anon;
revoke execute on function public.round_game_bets(bigint) from authenticated;
