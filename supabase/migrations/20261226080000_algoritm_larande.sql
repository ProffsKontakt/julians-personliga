-- Algoritmens facit. Varje omgång sätter betyg på alla aktier den valde mellan, även dem den lät bli.
-- Utfallet är procentenheter mot världsindex efter 7, 28 och 84 dagar. Det skrivs en gång.
create table algoritmbetyg (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  omgang       uuid not null references algoritmomgangar (id) on delete cascade,
  skapad       timestamptz not null default now(),
  dag          date not null,
  papper       text not null check (papper ~ '^[A-Z0-9]{1,12}$'),
  namn         text not null,
  valuta       text not null check (valuta in ('USD', 'EUR', 'SEK')),
  -- Hur troligt det är att aktien slår världsindex, i procent. Poängen är den utan modell.
  sannolikhet  numeric not null check (sannolikhet between 1 and 99),
  poang        numeric,
  skal         text not null check (skal in ('rapport', 'vardering', 'trend', 'kvalitet', 'nyhet', 'risk')),
  utfall_7     numeric,
  utfall_28    numeric,
  utfall_84    numeric,
  unique (omgang, papper)
);
create index algoritmbetyg_agare on algoritmbetyg (user_id, dag);

-- Slog tesen in? En avstämning per avslutad affär.
create table algoritmfacit (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references auth.users (id) on delete cascade,
  post      uuid not null unique references algoritmposter (id) on delete cascade,
  omgang    uuid not null references algoritmomgangar (id) on delete cascade,
  skapad    timestamptz not null default now(),
  utfall    text not null check (utfall in ('slog_in', 'slog_inte_in', 'oklart')),
  varfor    text not null,
  lardom    text not null,
  -- Affärens resultat minus världsindex under samma tid, i procentenheter.
  mot_index numeric
);
create index algoritmfacit_agare on algoritmfacit (user_id, skapad);
create index algoritmfacit_omgang on algoritmfacit (omgang);

create function private.las_algoritmbetyg() returns trigger language plpgsql set search_path = '' as $$
begin
  if (old.utfall_7 is not null and new.utfall_7 is distinct from old.utfall_7)
     or (old.utfall_28 is not null and new.utfall_28 is distinct from old.utfall_28)
     or (old.utfall_84 is not null and new.utfall_84 is distinct from old.utfall_84) then
    raise exception 'Utfallet är redan mätt och går inte att ändra.';
  end if;
  if (new.utfall_7 is not null and current_date <= old.dag + 7)
     or (new.utfall_28 is not null and current_date <= old.dag + 28)
     or (new.utfall_84 is not null and current_date <= old.dag + 84) then
    raise exception 'Tiden har inte gått än.';
  end if;
  return new;
end $$;
create trigger algoritmbetyg_las before update on algoritmbetyg
  for each row execute function private.las_algoritmbetyg();

do $$
declare t text;
begin
  foreach t in array array['algoritmbetyg', 'algoritmfacit'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('create policy %I on public.%I for all to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_agare', t);
    execute format('create policy %I on public.%I as restrictive for all to authenticated
      using ((select private.tvafaktor_ok())) with check ((select private.tvafaktor_ok()))', t || '_tvafaktor', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke truncate, delete, update on public.%I from authenticated', t);
  end loop;
end $$;
grant update (utfall_7, utfall_28, utfall_84) on algoritmbetyg to authenticated;

-- Betygen och avstämningarna skrivs i samma svep som besluten. Förvalen gör att den äldre
-- versionen av appen fungerar tills den nya är ute.
drop function skriv_algoritmomgang(jsonb, jsonb, jsonb, date);
create function skriv_algoritmomgang(
  p_omgang jsonb, p_kop jsonb, p_salj jsonb, p_dag date, p_betyg jsonb default '[]', p_facit jsonb default '[]'
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
  v_antal integer;
begin
  insert into public.algoritmomgangar (user_id, version, modell, innehall, underlag, kostnad)
  select (select auth.uid()), o.version, o.modell, o.innehall, o.underlag, o.kostnad
  from jsonb_to_record(p_omgang) as o(version integer, modell text, innehall jsonb, underlag text, kostnad numeric)
  returning id into v_id;

  insert into public.algoritmposter (user_id, omgang, beslutad, papper, typ, namn, valuta, belopp, stopp, motiv)
  select (select auth.uid()), v_id, p_dag, k.papper, k.typ, k.namn, k.valuta, k.belopp, k.stopp, k.motiv
  from jsonb_to_recordset(p_kop) as k(papper text, typ text, namn text, valuta text, belopp numeric, stopp numeric, motiv jsonb);

  update public.algoritmposter p set status = 'saljs', salj_beslutad = p_dag, salj_motiv = s.motiv
  from jsonb_to_recordset(p_salj) as s(id uuid, motiv text)
  where p.id = s.id and p.user_id = (select auth.uid()) and p.status = 'oppen';
  get diagnostics v_antal = row_count;
  if v_antal <> jsonb_array_length(p_salj) then
    raise exception 'Ett innehav ändrades under tiden. Kör omgången igen.';
  end if;

  insert into public.algoritmbetyg (user_id, omgang, dag, papper, namn, valuta, sannolikhet, poang, skal)
  select (select auth.uid()), v_id, p_dag, b.papper, b.namn, b.valuta, b.sannolikhet, b.poang, b.skal
  from jsonb_to_recordset(p_betyg) as b(papper text, namn text, valuta text, sannolikhet numeric, poang numeric, skal text);

  insert into public.algoritmfacit (user_id, post, omgang, utfall, varfor, lardom, mot_index)
  select (select auth.uid()), p.id, v_id, f.utfall, f.varfor, f.lardom, f.mot_index
  from jsonb_to_recordset(p_facit) as f(post uuid, utfall text, varfor text, lardom text, mot_index numeric)
  join public.algoritmposter p on p.id = f.post and p.user_id = (select auth.uid()) and p.status = 'stangd';
  get diagnostics v_antal = row_count;
  if v_antal <> jsonb_array_length(p_facit) then
    raise exception 'En affär som stämdes av är inte avslutad.';
  end if;

  update public.algoritmkonton set senaste = p_dag, kors_sedan = null where user_id = (select auth.uid());
  return v_id;
end $$;
revoke all on function skriv_algoritmomgang(jsonb, jsonb, jsonb, date, jsonb, jsonb) from public, anon;
grant execute on function skriv_algoritmomgang(jsonb, jsonb, jsonb, date, jsonb, jsonb) to authenticated;

-- Alla mogna utfall i ett anrop. Ett värde som redan finns står kvar.
create function mat_algoritmbetyg(p_rader jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare v_antal integer;
begin
  update public.algoritmbetyg b set
    utfall_7 = coalesce(b.utfall_7, r.utfall_7),
    utfall_28 = coalesce(b.utfall_28, r.utfall_28),
    utfall_84 = coalesce(b.utfall_84, r.utfall_84)
  from jsonb_to_recordset(p_rader) as r(id uuid, utfall_7 numeric, utfall_28 numeric, utfall_84 numeric)
  where b.id = r.id and b.user_id = (select auth.uid());
  get diagnostics v_antal = row_count;
  return v_antal;
end $$;
revoke all on function mat_algoritmbetyg(jsonb) from public, anon;
grant execute on function mat_algoritmbetyg(jsonb) to authenticated;
