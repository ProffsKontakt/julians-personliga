-- Hubben håller privatekonomi. Tre lager till, ovanpå radnivåsäkerheten.

-- 1. Tvåfaktor. Finns en verifierad faktor ger bara en session som angett koden
--    (aal2) tillgång till data. Ett stulet lösenord räcker då inte, inte ens
--    direkt mot databasens API. Utan faktor ändras ingenting.
create schema private;
grant usage on schema private to authenticated;

create function private.tvafaktor_ok() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    or not exists (
      select from auth.mfa_factors f
      where f.user_id = auth.uid() and f.status = 'verified'
    )
$$;
revoke execute on function private.tvafaktor_ok() from public, anon;
grant execute on function private.tvafaktor_ok() to authenticated;

-- Restriktiv: gäller UTÖVER ägarpolicyn, aldrig i stället för den.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated
       using ((select private.tvafaktor_ok())) with check ((select private.tvafaktor_ok()))',
      t || '_tvafaktor', t);
  end loop;
end $$;
create policy "tvafaktor" on storage.objects as restrictive for all to authenticated
  using ((select private.tvafaktor_ok())) with check ((select private.tvafaktor_ok()));

-- 2. Anonyma har ingenting i tabellerna att göra. RLS stoppade dem redan; nu
--    räcker inte ett fel i en policy för att läcka. TRUNCATE lyder inte under
--    RLS och tas därför även från inloggade.
revoke all on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke truncate, references, trigger on tables from authenticated;

-- 3. Kvittobilder: bara bilder, högst 10 MB.
update storage.buckets
  set file_size_limit = 10485760,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
  where id = 'kvitton';

-- Det enda en anonym får anropa. Håller databasen vaken, läser ingenting.
create function public.vaken() returns boolean
language sql stable set search_path = '' as $$ select true $$;
revoke execute on function public.vaken() from public;
grant execute on function public.vaken() to anon, authenticated;
