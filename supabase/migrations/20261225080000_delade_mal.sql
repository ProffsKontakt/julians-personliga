-- Två konton kan driva samma bolag. Bolagen har var sin rad per konto, och de som
-- står i samma grupp här håller sina mål lika: en ändring hos den ena skrivs till
-- de andra i samma transaktion. Ingen får läsa någon annans rader, så
-- radnivåsäkerheten är oförändrad. Bara den som når databasen direkt kan dela ett bolag.
create table private.delade_bolag (
  company_id uuid primary key references public.companies (id) on delete cascade,
  grupp      uuid not null
);
create index on private.delade_bolag (grupp);
alter table private.delade_bolag enable row level security;
revoke all on private.delade_bolag from public, anon, authenticated;

create function private.synka_mal() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  annat record;
  gammalt text := case when tg_op = 'INSERT' then new.namn else old.namn end;
begin
  -- Djupare än ett: antingen den här funktionens egna skrivningar, eller ett bolag
  -- eller konto som raderas. Ett raderat konto ska inte ta med sig den andras mål.
  if pg_trigger_depth() > 1 then return null; end if;

  for annat in
    select b.company_id, c.user_id
    from private.delade_bolag mitt
    join private.delade_bolag b on b.grupp = mitt.grupp and b.company_id <> mitt.company_id
    join public.companies c on c.id = b.company_id
    where mitt.company_id = case when tg_op = 'DELETE' then old.company_id else new.company_id end
  loop
    if tg_op = 'DELETE' then
      delete from public.mal where company_id = annat.company_id and namn = gammalt;
      continue;
    end if;
    -- Namnet är unikt inom bolaget och parar ihop raderna.
    update public.mal set namn = new.namn, start = new.start, slut = new.slut,
                          ordervarde = new.ordervarde, marginal = new.marginal
      where company_id = annat.company_id and namn = gammalt;
    if not found then
      insert into public.mal (user_id, company_id, namn, start, slut, ordervarde, marginal)
        values (annat.user_id, annat.company_id, new.namn, new.start, new.slut, new.ordervarde, new.marginal);
    end if;
  end loop;
  return null;
end $$;
revoke execute on function private.synka_mal() from public, anon, authenticated;

create trigger synka_mal after insert or update or delete on public.mal
  for each row execute function private.synka_mal();
