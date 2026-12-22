-- Hubben har exakt en användare. Står registrering öppen i Supabase kan vem
-- som helst annars skapa ett konto. RLS skyddar datan, men ett främmande
-- konto i projektet är ändå fel.
--
-- Låset ligger i databasen, inte i gränssnittet, eftersom gränssnittet går att
-- gå förbi genom att anropa auth-API:t direkt.
--
-- ADRESSEN NEDAN ÄR EN PLATSHÅLLARE. Den riktiga står bara i databasen. I en
-- nybyggd databas är låset därför stängt för alla tills funktionen skapats om
-- med ägarens adress — se "Bygga upp databasen från noll" i README.md.

create or replace function public.endast_tillaten_agare()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog'
as $$
begin
  if lower(new.email) is distinct from 'agare@example.invalid' then
    raise exception 'Registrering är avstängd för den här hubben.'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

revoke execute on function public.endast_tillaten_agare() from anon, authenticated, public;

drop trigger if exists endast_tillaten_agare on auth.users;

create trigger endast_tillaten_agare
  before insert on auth.users
  for each row
  execute function public.endast_tillaten_agare();
