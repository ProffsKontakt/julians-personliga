-- Affärer och månadskostnader från hubben (bolagets eget system). Hubben äger raderna:
-- appen visar dem och skriver dem bara genom synka_hubben().

alter table companies add column hubb_synkad_at timestamptz;
comment on column companies.hubb_synkad_at is 'När hubben senast hämtades. Null: bolaget är inte kopplat.';
-- Hubben är ett enda bolags system. Kopplas två räknas allt dubbelt.
create unique index companies_en_hubb on companies (user_id) where hubb_synkad_at is not null;

alter table fixed_costs
  add column ursprung  deal_ursprung not null default 'manuell',
  add column extern_id text,
  add constraint fixed_costs_extern_id_foljer_ursprung check (
    (ursprung = 'manuell' and extern_id is null)
    or (ursprung = 'crm' and extern_id is not null)
  );
create unique index fixed_costs_extern_id_unik
  on fixed_costs (company_id, extern_id)
  where extern_id is not null;

-- Skriver hela hubbens svar, eller ingenting. Rader som inte längre finns i
-- hubben (en hävd affär) tas bort. Handskrivna rader rörs aldrig.
-- Security invoker: radnivåsäkerheten och tvåfaktorn gäller som vanligt.
create function public.synka_hubben(p_bolag uuid, p_affarer jsonb, p_kostnader jsonb) returns void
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
                            kund, titel, status, varde, rorlig_kostnad, oppnad, stangd, note)
  select auth.uid(), p_bolag, 'crm', a.extern_id, now(),
         a.kund, a.titel, a.status, a.varde, a.rorlig_kostnad, a.oppnad, a.stangd, a.note
  from jsonb_to_recordset(p_affarer) as a (
    extern_id text, kund text, titel text, status public.deal_status, varde numeric,
    rorlig_kostnad numeric, oppnad date, stangd date, note text)
  on conflict (company_id, extern_id) where extern_id is not null do update set
    synkad_at = excluded.synkad_at, kund = excluded.kund, titel = excluded.titel,
    status = excluded.status, varde = excluded.varde, rorlig_kostnad = excluded.rorlig_kostnad,
    oppnad = excluded.oppnad, stangd = excluded.stangd, note = excluded.note;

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
revoke execute on function public.synka_hubben(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.synka_hubben(uuid, jsonb, jsonb) to authenticated;
