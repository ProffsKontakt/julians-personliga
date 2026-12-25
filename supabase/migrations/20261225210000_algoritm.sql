-- Det simulerade handelskontot. Inga riktiga pengar och inga riktiga order.
-- Ett konto per person, i dollar, och det går inte att börja om: då hade bara de bra försöken synts.
create table algoritmkonton (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null unique references auth.users (id) on delete cascade,
  skapad     timestamptz not null default now(),
  start      numeric not null default 2000 check (start > 0),
  -- Dagar mellan omgångarna när appen öppnas.
  takt       integer not null default 7 check (takt in (1, 7)),
  pausad     boolean not null default false,
  senaste    date,
  -- Satt medan en omgång körs, så att två öppna telefoner inte betalar för samma sak.
  kors_sedan timestamptz
);

-- Varje beslut, med det modellen fick läsa. Skrivs en gång och ändras aldrig.
create table algoritmomgangar (
  id       uuid primary key default gen_random_uuid(),
  user_id  uuid not null references auth.users (id) on delete cascade,
  skapad   timestamptz not null default now(),
  version  integer not null,
  modell   text not null,
  innehall jsonb not null check (jsonb_typeof(innehall) = 'object'),
  underlag text not null,
  -- Vad omgången kostade hos modellens leverantör, i dollar.
  kostnad  numeric not null default 0 check (kostnad >= 0)
);
create index algoritmomgangar_senaste on algoritmomgangar (user_id, skapad desc);

-- En rad per innehav, från beslut till försäljning. Kurserna är i papprets valuta och utan avgift.
create table algoritmposter (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  omgang         uuid not null references algoritmomgangar (id) on delete cascade,
  skapad         timestamptz not null default now(),
  beslutad       date not null,
  papper         text not null check (papper ~ '^[A-Z0-9]{1,12}$'),
  typ            text not null check (typ in ('aktie', 'etf', 'krypto')),
  namn           text not null,
  valuta         text not null check (valuta in ('USD', 'EUR', 'SEK')),
  -- Dollar att köpa för, och hur långt under toppen innehavet säljs.
  belopp         numeric not null check (belopp > 0),
  stopp          numeric not null check (stopp > 0 and stopp < 100),
  motiv          jsonb not null check (jsonb_typeof(motiv) = 'object'),
  status         text not null default 'vantar' check (status in ('vantar', 'oppen', 'saljs', 'stangd', 'struken')),
  kop_dag        date,
  kop_kurs       numeric check (kop_kurs > 0),
  kop_vaxel      numeric check (kop_vaxel > 0),
  kop_avgift     numeric check (kop_avgift >= 0),
  antal          numeric check (antal > 0),
  salj_beslutad  date,
  salj_motiv     text,
  salj_dag       date,
  salj_kurs      numeric check (salj_kurs > 0),
  salj_vaxel     numeric check (salj_vaxel > 0),
  salj_avgift    numeric check (salj_avgift >= 0),
  salj_orsak     text check (salj_orsak in ('beslut', 'stopp')),
  -- Kursen är alltid från en dag efter beslutet.
  check (kop_dag > beslutad and salj_dag >= kop_dag and salj_beslutad >= beslutad),
  check ((status in ('oppen', 'saljs', 'stangd')) = (num_nonnulls(kop_dag, kop_kurs, kop_vaxel, kop_avgift, antal) = 5)),
  check ((status = 'stangd') = (num_nonnulls(salj_dag, salj_kurs, salj_vaxel, salj_avgift, salj_orsak) = 5)),
  check (status <> 'saljs' or salj_beslutad is not null)
);
create index algoritmposter_agare on algoritmposter (user_id, skapad);
create index algoritmposter_omgang on algoritmposter (omgang);
-- Samma papper ägs högst en gång åt gången.
create unique index algoritmposter_ett on algoritmposter (user_id, papper) where status in ('vantar', 'oppen', 'saljs');

-- Det som hänt går inte att ändra i efterhand, inte ens av ägaren.
create function private.las_algoritmpost() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status in ('stangd', 'struken') then
    raise exception 'Affären är avslutad och går inte att ändra.';
  end if;
  if (new.user_id, new.omgang, new.skapad, new.beslutad, new.papper, new.typ, new.namn, new.valuta, new.belopp, new.stopp, new.motiv)
     is distinct from
     (old.user_id, old.omgang, old.skapad, old.beslutad, old.papper, old.typ, old.namn, old.valuta, old.belopp, old.stopp, old.motiv)
     or (old.kop_dag is not null and (new.kop_dag, new.kop_kurs, new.kop_vaxel, new.kop_avgift, new.antal)
     is distinct from (old.kop_dag, old.kop_kurs, old.kop_vaxel, old.kop_avgift, old.antal)) then
    raise exception 'Beslutet och köpet går inte att ändra i efterhand.';
  end if;
  return new;
end $$;
create trigger algoritmposter_las before update on algoritmposter
  for each row execute function private.las_algoritmpost();

do $$
declare t text;
begin
  foreach t in array array['algoritmkonton', 'algoritmomgangar', 'algoritmposter'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy %I on %I for all to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_agare', t);
    execute format('create policy %I on %I as restrictive for all to authenticated
      using ((select private.tvafaktor_ok())) with check ((select private.tvafaktor_ok()))', t || '_tvafaktor', t);
    execute format('revoke all on %I from anon', t);
    execute format('revoke truncate, delete on %I from authenticated', t);
  end loop;
end $$;
revoke update on algoritmomgangar from authenticated;
revoke update on algoritmkonton from authenticated;
grant update (takt, pausad, senaste, kors_sedan) on algoritmkonton to authenticated;

-- Omgången, köpen och försäljningarna skrivs tillsammans eller inte alls.
create function skriv_algoritmomgang(p_omgang jsonb, p_kop jsonb, p_salj jsonb, p_dag date) returns uuid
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

  update public.algoritmkonton set senaste = p_dag, kors_sedan = null where user_id = (select auth.uid());
  return v_id;
end $$;
revoke all on function skriv_algoritmomgang(jsonb, jsonb, jsonb, date) from public, anon;
grant execute on function skriv_algoritmomgang(jsonb, jsonb, jsonb, date) to authenticated;
