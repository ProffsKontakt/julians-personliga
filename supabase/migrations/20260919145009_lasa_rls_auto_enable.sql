-- rls_auto_enable() är Supabases skyddsnät: en event trigger som slår på RLS
-- på nyskapade tabeller i public. Den ska aldrig anropas av en klient, men
-- anon och authenticated har från början EXECUTE på den via /rest/v1/rpc/.
-- Att återkalla det påverkar inte triggern, som kör som sin ägare.
--
-- Funktionen skapas av Supabase, inte av oss, och finns inte i alla projekt.
-- Därför villkoret: utan det går en tom databas inte att bygga upp.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from anon, authenticated, public;
  end if;
end $$;
