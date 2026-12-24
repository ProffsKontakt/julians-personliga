-- Kontroller mot ett schema byggt från noll. Varje brott avbryter med fel.

-- Varje tabell: RLS på, force, user_id och minst en policy mot auth.uid().
do $$
declare t record;
begin
  for t in select oid, relname, relrowsecurity r, relforcerowsecurity f
           from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' loop
    assert t.r and t.f, format('%s saknar RLS med force', t.relname);
    assert exists (select from pg_attribute where attrelid = t.oid and attname = 'user_id' and attnotnull),
      format('%s saknar user_id', t.relname);
    assert exists (select from pg_policies where schemaname = 'public' and tablename = t.relname
                   and permissive = 'PERMISSIVE'),
      format('%s saknar policy', t.relname);
    assert not exists (
      select from pg_policies where schemaname = 'public' and tablename = t.relname and permissive = 'PERMISSIVE'
        and (qual not like '%auth.uid()%' or with_check not like '%auth.uid()%'
             or with_check is null or roles <> '{authenticated}')),
      format('%s har en policy som inte låser till ägaren', t.relname);
    assert exists (
      select from pg_policies where schemaname = 'public' and tablename = t.relname
        and permissive = 'RESTRICTIVE' and cmd = 'ALL' and roles = '{authenticated}'
        and qual like '%tvafaktor_ok()%' and with_check like '%tvafaktor_ok()%'),
      format('%s saknar tvåfaktorpolicy', t.relname);
    assert not has_table_privilege('anon', t.oid, 'select, insert, update, delete, truncate'),
      format('anonyma har rättigheter i %s', t.relname);
    assert not has_table_privilege('authenticated', t.oid, 'truncate'),
      format('inloggade kan tömma %s förbi RLS', t.relname);
  end loop;
  assert (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') >= 12,
    'tabeller saknas';
end $$;

-- Registrering är stängd för alla tills ägarens adress satts.
do $$
begin
  begin
    insert into auth.users (email) values ('nagon@example.com');
  exception when insufficient_privilege then return;
  end;
  raise exception 'främmande adress gick att registrera';
end $$;

alter table auth.users disable trigger endast_tillaten_agare;
insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');
alter table auth.users enable trigger endast_tillaten_agare;

-- A skriver, B och en anonym ser ingenting och kan inte skriva i A:s namn.
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000a';
insert into companies (user_id, namn) values (auth.uid(), 'A AB');
insert into deals (user_id, company_id, kund, titel, varde, rorlig_kostnad)
  select auth.uid(), id, 'K', 'T', 1000, 400 from companies;
insert into storage.objects (bucket_id, name) values ('kvitton', auth.uid() || '/a.jpg');

-- Återkommande kostnad: ny rad, avslut med upsert, och villkoren på slutmånaden.
insert into fixed_costs (id, user_id, company_id, manad, belopp, aterkommer)
  select '00000000-0000-0000-0000-0000000000c1', auth.uid(), id, '2026-01', 100, true from companies;
insert into fixed_costs (id, user_id, company_id, manad, belopp, aterkommer, slutar)
  select x.id, auth.uid(), c.id, x.manad, x.belopp, true, x.slutar
  from companies c, (values
    ('00000000-0000-0000-0000-0000000000c1'::uuid, '2026-01', 100, '2026-05'),
    ('00000000-0000-0000-0000-0000000000c2'::uuid, '2026-06', 120, null)) x (id, manad, belopp, slutar)
  on conflict (id) do update set slutar = excluded.slutar;
do $$ begin
  assert (select count(*) from fixed_costs) = 2, 'upsert på fixed_costs dubblerar';
  begin
    update fixed_costs set slutar = '2025-12' where manad = '2026-01';
    raise exception 'slutmånad före startmånad godtogs' using errcode = 'P0001';
  exception when check_violation then null; end;
  begin
    update fixed_costs set aterkommer = false where slutar is not null;
    raise exception 'slutmånad utan återkommande godtogs' using errcode = 'P0001';
  exception when check_violation then null; end;
end $$;

do $$ begin
  assert (select tb from deals) = 600, 'täckningsbidraget räknas fel';
end $$;

-- Bara den senaste omvärldsbilden sparas.
insert into omvarldsbilder (user_id, text) values (auth.uid(), 'ett');
insert into omvarldsbilder (user_id, text) values (auth.uid(), 'två')
  on conflict (user_id) do update set text = excluded.text;
do $$ begin
  assert (select string_agg(text, ',') from omvarldsbilder) = 'två', 'omvärldsbilden skrivs inte över';
end $$;

-- Konton: raderas banken ligger insättningarna och innehaven kvar, utan konto.
insert into banker (id, user_id, namn) values ('00000000-0000-0000-0000-0000000000d1', auth.uid(), 'Banken');
insert into konton (id, user_id, bank_id, namn, typ) values
  ('00000000-0000-0000-0000-0000000000e1', auth.uid(), '00000000-0000-0000-0000-0000000000d1', 'Ett', 'ISK'),
  ('00000000-0000-0000-0000-0000000000e2', auth.uid(), '00000000-0000-0000-0000-0000000000d1', 'Två', 'KF');
insert into holdings (user_id, kind, name, quantity, avg_cost, konto_id)
  values (auth.uid(), 'fond', 'F', 1, 1, '00000000-0000-0000-0000-0000000000e1');
insert into cashflows (user_id, date, amount, type, konto_id, till_konto_id) values
  (auth.uid(), '2026-01-01', 5, 'insattning', '00000000-0000-0000-0000-0000000000e1', null),
  (auth.uid(), '2026-01-02', 5, 'overforing', '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e2');
do $$ begin
  begin
    update cashflows set till_konto_id = '00000000-0000-0000-0000-0000000000e2' where type = 'insattning';
    raise exception 'en insättning fick ett mottagarkonto' using errcode = 'P0001';
  exception when check_violation then null; end;
  begin
    update cashflows set till_konto_id = konto_id where type = 'overforing';
    raise exception 'en överföring till samma konto godtogs' using errcode = 'P0001';
  exception when check_violation then null; end;
  begin
    insert into konton (user_id, bank_id, namn, typ)
      values (auth.uid(), '00000000-0000-0000-0000-0000000000d1', 'Ett', 'AF');
    raise exception 'två konton med samma namn i en bank' using errcode = 'P0001';
  exception when unique_violation then null; end;
  begin
    update konton set saldo = 5;
    raise exception 'cash utan datum godtogs' using errcode = 'P0001';
  exception when check_violation then null; end;
  begin
    update konton set saldo = -1, saldo_per = '2026-01-01';
    raise exception 'negativ cash godtogs' using errcode = 'P0001';
  exception when check_violation then null; end;
  update konton set saldo = 0, saldo_per = '2026-01-01', typ = 'SPAR';
  delete from banker;
  assert (select count(*) from konton) = 0, 'kontona blev kvar utan bank';
  assert (select count(*) from cashflows where konto_id is null and till_konto_id is null) = 2, 'insättningar försvann med banken';
  assert (select count(*) from holdings where konto_id is null) = 1, 'innehav försvann med banken';
end $$;
insert into banker (user_id, namn) values (auth.uid(), 'Banken');

-- Hubben: upsert, borttag av det som försvunnit, och handskrivet orört.
do $$
declare
  bolag uuid := (select id from companies);
  manader jsonb := '[{"extern_id":"2026-12:loner","manad":"2026-12","kategori":"loner","belopp":10,"note":null}]';
  a jsonb := '{"extern_id":"a","kund":"K","titel":"T","status":"vunnen","varde":10,"rorlig_kostnad":4,"oppnad":"2026-06-01","stangd":"2026-07-01","note":null}';
begin
  perform synka_hubben(bolag, jsonb_build_array(a, a || '{"extern_id":"b"}'), manader);
  perform synka_hubben(bolag, jsonb_build_array(a || '{"varde":20,"saljare":"S","kalla":"X","innehall":{"produkter":["sol"]}}'), manader);
  assert (select saljare || kalla || (innehall -> 'produkter' ->> 0) from deals where ursprung = 'crm') = 'SXsol', 'innehållet skrivs fel';
  assert (select kostnad is null and not kostnad_okand from deals where ursprung = 'crm'), 'ett svar utan kostnadsfälten tolkas fel';
  perform synka_hubben(bolag, jsonb_build_array(a || '{"varde":20,"kostnad":{"material":3},"kostnad_okand":true}'), manader);
  assert (select kostnad_okand and (kostnad ->> 'material') = '3' from deals where ursprung = 'crm'), 'kostnaden skrivs fel';
  assert (select string_agg(extern_id || varde::int, ',') from deals where ursprung = 'crm') = 'a20', 'synken skriver fel';
  assert (select count(*) from deals where ursprung = 'manuell') = 1, 'synken rörde en handskriven affär';
  assert (select count(*) from fixed_costs where ursprung = 'crm') = 1, 'synken dubblerar kostnader';
  assert (select count(*) from fixed_costs where ursprung = 'manuell') = 2, 'synken rörde en handskriven kostnad';
  begin
    perform synka_hubben(bolag, '[]', manader);
    raise exception 'ett tomt svar tömde bolaget' using errcode = 'P0002';
  exception when raise_exception then null; end;
  begin
    -- Den andra affären är ogiltig: ingenting får skrivas.
    perform synka_hubben(bolag, jsonb_build_array(a || '{"varde":30}', a || '{"extern_id":"c","stangd":null}'), manader);
    raise exception 'en ogiltig affär godtogs' using errcode = 'P0002';
  exception when check_violation then null; end;
  assert (select varde from deals where ursprung = 'crm') = 20, 'ett avbrutet svar skrevs delvis';
  begin
    insert into companies (user_id, namn, hubb_synkad_at) values (auth.uid(), 'Tvåan', now());
    raise exception 'två bolag gick att koppla' using errcode = 'P0002';
  exception when unique_violation then null; end;
end $$;
-- Mål: perioden kan inte sluta före den börjar, och en marginal är en andel.
insert into mal (user_id, company_id, namn, start, slut, ordervarde, marginal)
  select auth.uid(), id, 'Året', '2026-06', '2027-06', 100, 10 from companies;
do $$ begin
  begin
    update mal set slut = '2026-05';
    raise exception 'ett mål slutade före sin start' using errcode = 'P0001';
  exception when check_violation then null; end;
  begin
    update mal set marginal = 100;
    raise exception 'en marginal på 100 procent godtogs' using errcode = 'P0001';
  exception when check_violation then null; end;
end $$;
create temp table bolag_a as select id from companies;
grant select on bolag_a to authenticated;

set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  begin
    perform synka_hubben((select id from bolag_a), '[{}]', '[{}]');
    raise exception 'B kunde synka A:s bolag' using errcode = 'P0002';
  exception when raise_exception then null; end;
  assert (select count(*) from omvarldsbilder) = 0, 'B ser A:s omvärldsbild';
  assert (select count(*) from companies) = 0, 'B ser A:s bolag';
  assert (select count(*) from banker) = 0, 'B ser A:s banker';
  assert (select count(*) from mal) = 0, 'B ser A:s mål';
  assert (select count(*) from storage.objects) = 0, 'B ser A:s kvittobilder';
  begin
    insert into companies (user_id, namn) values ('00000000-0000-0000-0000-00000000000a', 'X');
    raise exception 'B kunde skriva i A:s namn' using errcode = 'P0001';
  exception when insufficient_privilege then null; end;
  begin
    insert into storage.objects (bucket_id, name)
      values ('kvitton', '00000000-0000-0000-0000-00000000000a/x.jpg');
    raise exception 'B kunde lägga en bild i A:s mapp' using errcode = 'P0001';
  exception when insufficient_privilege then null; end;
end $$;

-- A slår på tvåfaktor: utan angiven kod syns och skrivs ingenting.
reset role;
insert into auth.mfa_factors values ('00000000-0000-0000-0000-00000000000a', 'unverified');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000a';
set test.aal = 'aal1';
do $$ begin
  assert (select count(*) from companies) = 1, 'en obekräftad faktor låste ute ägaren';
end $$;
reset role;
update auth.mfa_factors set status = 'verified';
set role authenticated;
do $$ begin
  assert (select count(*) from companies) = 0, 'bolag syns utan tvåfaktorskod';
  assert (select count(*) from storage.objects) = 0, 'bilder syns utan tvåfaktorskod';
  begin
    insert into companies (user_id, namn) values (auth.uid(), 'X');
    raise exception 'gick att skriva utan tvåfaktorskod' using errcode = 'P0001';
  exception when insufficient_privilege then null; end;
end $$;
set test.aal = 'aal2';
do $$ begin
  assert (select count(*) from companies) = 1, 'rätt kod släppte inte in ägaren';
end $$;

reset test.uid;
reset test.aal;
set role anon;
do $$ begin
  assert vaken(), 'pingen fungerar inte';
  assert not has_function_privilege('synka_hubben(uuid, jsonb, jsonb)', 'execute'), 'anonym får synka';
  begin
    perform from companies;
    raise exception 'anonym kunde läsa' using errcode = 'P0001';
  exception when insufficient_privilege then null; end;
  begin
    insert into companies (user_id, namn) values ('00000000-0000-0000-0000-00000000000a', 'X');
    raise exception 'anonym kunde skriva' using errcode = 'P0001';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
