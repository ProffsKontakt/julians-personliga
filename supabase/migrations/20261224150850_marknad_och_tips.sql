-- Underlaget för köptips: alla fonder och aktier med nyckeltal och poäng, en
-- mätpunkt i veckan bakåt, och varje tips som getts med kursen den dagen.
-- Utan de två sista går det aldrig att säga om poängen eller tipsen var bra.

create type papper_slag as enum ('fond', 'aktie');
create type tips_status as enum ('ny', 'bevakad', 'kopt', 'avfardad');

create table marknad (
  user_id    uuid not null references auth.users (id) on delete cascade,
  id         text not null,
  slag       papper_slag not null,
  namn       text not null,
  isin       text,
  grupp      text not null,
  land       text,
  valuta     text not null,
  kurs       numeric not null check (kurs > 0),
  kursdag    date not null,
  rapport    date,
  tal        jsonb not null default '{}',
  -- null: siffrorna räcker inte till en poäng. Det är inte noll.
  poang      smallint check (poang between 0 and 100),
  delar      jsonb not null default '{}',
  uppdaterad timestamptz not null default now(),
  primary key (user_id, id)
);
create index marknad_poang on marknad (user_id, slag, poang desc nulls last, id);

-- Veckans första siffror, orörda efteråt. Annars mäts poängen mot det som hände sedan.
create table marknad_historik (
  user_id uuid not null references auth.users (id) on delete cascade,
  id      text not null,
  vecka   date not null check (extract(isodow from vecka) = 1),
  slag    papper_slag not null,
  kurs    numeric not null,
  poang   smallint,
  tal     jsonb not null default '{}',
  primary key (user_id, vecka, id)
);

create table tips (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  -- Tips som gavs samtidigt.
  omgang       uuid not null,
  skapad       timestamptz not null default now(),
  papper       text not null,
  slag         papper_slag not null,
  namn         text not null,
  isin         text,
  grupp        text not null,
  valuta       text not null,
  poang        smallint,
  -- Så gick tipset att köpa då, och en global indexfond samma dag.
  kurs         numeric not null check (kurs > 0),
  kursdag      date not null,
  vaxelkurs    numeric not null check (vaxelkurs > 0),
  index_kurs   numeric check (index_kurs > 0),
  -- Varför, risker, vad som ändrar bedömningen, storlek och källor.
  innehall     jsonb not null,
  status       tips_status not null default 'ny',
  status_dag   date
);
create index tips_senaste on tips (user_id, skapad desc);

-- Omvärldsbilden sparas nu varje gång, så att den går att jämföra med den förra.
alter table omvarldsbilder add column id uuid not null default gen_random_uuid();
alter table omvarldsbilder drop constraint omvarldsbilder_pkey;
alter table omvarldsbilder add primary key (id);
alter table omvarldsbilder add column innehall jsonb;
create index omvarldsbilder_senaste on omvarldsbilder (user_id, skapad desc);

do $$
declare t text;
begin
  foreach t in array array['marknad', 'marknad_historik', 'tips'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format(
      'create policy %I on %I for all to authenticated
         using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t || '_agare', t);
    execute format(
      'create policy %I on %I as restrictive for all to authenticated
         using ((select private.tvafaktor_ok())) with check ((select private.tvafaktor_ok()))',
      t || '_tvafaktor', t);
    execute format('revoke all on %I from anon', t);
    execute format('revoke truncate on %I from authenticated', t);
  end loop;
end $$;

-- Byter ut allt av ett slag i ett svep, som den inloggade användaren. Antingen
-- hela listan eller ingenting.
create function skriv_marknad(p_slag papper_slag, p_rader jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  v_uid   uuid := (select auth.uid());
  v_antal integer;
  v_fanns integer;
begin
  select count(*) into v_antal from jsonb_array_elements(p_rader);
  select count(*) into v_fanns from public.marknad where user_id = v_uid and slag = p_slag;
  -- En halv lista ser ut som att resten försvunnit. Då är den gamla bättre.
  if v_antal = 0 or v_antal < v_fanns / 2 then
    raise exception 'för få rader: % av %', v_antal, v_fanns using errcode = '22023';
  end if;

  delete from public.marknad where user_id = v_uid and slag = p_slag;
  insert into public.marknad
    (user_id, id, slag, namn, isin, grupp, land, valuta, kurs, kursdag, rapport, tal, poang, delar)
  select v_uid, r.id, p_slag, r.namn, r.isin, r.grupp, r.land, r.valuta, r.kurs, r.kursdag, r.rapport,
         coalesce(r.tal, '{}'), r.poang, coalesce(r.delar, '{}')
  from jsonb_to_recordset(p_rader) as r (
    id text, namn text, isin text, grupp text, land text, valuta text, kurs numeric,
    kursdag date, rapport date, tal jsonb, poang smallint, delar jsonb);

  -- Bara det som har poäng: det är de papperen facit handlar om.
  insert into public.marknad_historik (user_id, id, vecka, slag, kurs, poang, tal)
  select v_uid, m.id, date_trunc('week', now() at time zone 'Europe/Stockholm')::date, p_slag, m.kurs, m.poang, m.tal
  from public.marknad m where m.user_id = v_uid and m.slag = p_slag and m.poang is not null
  on conflict do nothing;
  return v_antal;
end $$;

-- Facit för poängen: hur det gått för papperen som låg i varje femtedel den
-- veckan. Median, så att en aktieuppdelning inte förstör siffran.
create function poangens_facit(p_vecka date)
returns table (slag papper_slag, femtedel integer, antal integer, utveckling numeric)
language sql stable security invoker set search_path = '' as $$
  with da as (
    select h.slag, h.id, h.kurs,
           ntile(5) over (partition by h.slag order by h.poang desc, h.id)::integer as femtedel
    from public.marknad_historik h
    where h.user_id = (select auth.uid()) and h.vecka = p_vecka
  )
  select da.slag, da.femtedel, count(*)::integer,
         round((percentile_cont(0.5) within group (order by (m.kurs / da.kurs)::double precision) * 100 - 100)::numeric, 1)
  from da join public.marknad m on m.id = da.id and m.user_id = (select auth.uid())
  group by 1, 2 order by 1, 2
$$;

-- Veckorna det finns mätpunkter för.
create function facitveckor() returns setof date
language sql stable security invoker set search_path = '' as $$
  select distinct vecka from public.marknad_historik where user_id = (select auth.uid()) order by 1
$$;

-- Vad som finns att välja mellan, per grupp, och hur färskt det är.
create function marknadslage()
returns table (slag papper_slag, grupp text, antal integer, bedomda integer, uppdaterad timestamptz)
language sql stable security invoker set search_path = '' as $$
  select slag, grupp, count(*)::integer, count(poang)::integer, min(uppdaterad)
  from public.marknad where user_id = (select auth.uid()) group by 1, 2 order by 1, 2
$$;

revoke all on function skriv_marknad(papper_slag, jsonb), poangens_facit(date), facitveckor(), marknadslage() from public, anon;
grant execute on function skriv_marknad(papper_slag, jsonb), poangens_facit(date), facitveckor(), marknadslage() to authenticated;
