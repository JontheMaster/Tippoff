-- is_admin() war über die Standard-Freigabe für PUBLIC weiter für anon aufrufbar.
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
