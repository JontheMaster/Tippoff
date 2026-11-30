-- Der Sync (service_role) entfernt abgesagte oder verlegte Spiele aus Runden und muss dabei
-- Einsätze erstatten können. Nach „revoke … from public“ braucht service_role eigene Rechte.
grant execute on function public.refund_round_game(bigint, text) to service_role;
grant execute on function public.round_game_bets(bigint)         to service_role;
