-- Vad en affärs rörliga kostnad består av, ur hubben, och om den alls är känd.
-- En vunnen affär utan känd kostnad räknas i omsättningen men inte i TB: utan
-- flaggan hade den sett ut som ren vinst. Funktionen är densamma som förut med
-- två fält till, så app och databas kan bytas i valfri ordning.

alter table deals
  add column kostnad       jsonb,
  add column kostnad_okand boolean not null default false,
  add constraint deals_kostnad_objekt check (kostnad is null or jsonb_typeof(kostnad) = 'object');
comment on column deals.kostnad is 'Material och arbete, och om de kommer ur fakturor. Null: okänt eller handskrivet.';

create or replace function public.synka_hubben(p_bolag uuid, p_affarer jsonb, p_kostnader jsonb) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  -- Ett tomt svar är ett fel hos hubben, inte ett bolag utan affärer.
  if coalesce(jsonb_array_length(p_affarer), 0) = 0 or coalesce(jsonb_array_length(p_kostnader), 0) = 0 then
    raise exception 'Hubbens svar är tomt';
  end if;

  -- Först: låser bolagsraden, så att två synkar går efter varandra.
  update public.companies set hubb_synkad_at = now() where id = p_bolag;
  if not found then
    raise exception 'Bolaget finns inte';
  end if;

  insert into public.deals (user_id, company_id, ursprung, extern_id, synkad_at,
                            kund, titel, status, varde, rorlig_kostnad, oppnad, stangd, note,
                            saljare, kalla, innehall, kostnad, kostnad_okand)
  select auth.uid(), p_bolag, 'crm', a.extern_id, now(),
         a.kund, a.titel, a.status, a.varde, a.rorlig_kostnad, a.oppnad, a.stangd, a.note,
         a.saljare, a.kalla, a.innehall, a.kostnad, coalesce(a.kostnad_okand, false)
  from jsonb_to_recordset(p_affarer) as a (
    extern_id text, kund text, titel text, status public.deal_status, varde numeric,
    rorlig_kostnad numeric, oppnad date, stangd date, note text,
    saljare text, kalla text, innehall jsonb, kostnad jsonb, kostnad_okand boolean)
  on conflict (company_id, extern_id) where extern_id is not null do update set
    synkad_at = excluded.synkad_at, kund = excluded.kund, titel = excluded.titel,
    status = excluded.status, varde = excluded.varde, rorlig_kostnad = excluded.rorlig_kostnad,
    oppnad = excluded.oppnad, stangd = excluded.stangd, note = excluded.note,
    saljare = excluded.saljare, kalla = excluded.kalla, innehall = excluded.innehall,
    kostnad = excluded.kostnad, kostnad_okand = excluded.kostnad_okand;

  delete from public.deals d
  where d.company_id = p_bolag and d.ursprung = 'crm'
    and not exists (select from jsonb_array_elements(p_affarer) a where a ->> 'extern_id' = d.extern_id);

  insert into public.fixed_costs (user_id, company_id, ursprung, extern_id, manad, kategori, belopp, note)
  select auth.uid(), p_bolag, 'crm', k.extern_id, k.manad, k.kategori, k.belopp, k.note
  from jsonb_to_recordset(p_kostnader) as k (
    extern_id text, manad text, kategori public.cost_category, belopp numeric, note text)
  on conflict (company_id, extern_id) where extern_id is not null do update set
    manad = excluded.manad, kategori = excluded.kategori, belopp = excluded.belopp, note = excluded.note;

  delete from public.fixed_costs f
  where f.company_id = p_bolag and f.ursprung = 'crm'
    and not exists (select from jsonb_array_elements(p_kostnader) k where k ->> 'extern_id' = f.extern_id);
end $$;
