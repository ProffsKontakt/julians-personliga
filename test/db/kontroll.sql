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

-- En adress i listan går att registrera, oavsett stora bokstäver. Bara A får nå hubben.
insert into private.tillatna values ('a@example.com'), ('b@example.com');
insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a', 'A@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');
insert into private.hubbehorig values ('00000000-0000-0000-0000-00000000000a');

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

-- Varje omvärldsbild sparas, så att den nya går att jämföra med den förra.
insert into omvarldsbilder (user_id, text) values (auth.uid(), 'ett'), (auth.uid(), 'två');
do $$ begin
  assert (select count(*) from omvarldsbilder) = 2, 'den förra omvärldsbilden skrevs över';
end $$;

-- Marknaden byts i ett svep, veckans första mätpunkt ligger kvar, och en halv lista avvisas.
do $$
declare rader jsonb;
begin
  select jsonb_agg(jsonb_build_object('id', i::text, 'namn', 'F' || i, 'grupp', 'G', 'valuta', 'SEK',
    'kurs', 100, 'kursdag', '2026-12-23', 'poang', i * 10, 'tal', '{"avgift":0.2}'::jsonb)) into rader
  from generate_series(1, 10) i;
  assert skriv_marknad('fond', rader) = 10, 'alla rader skrevs inte';
  -- De bästa har stigit mest när listan läses nästa gång.
  select jsonb_agg(r || jsonb_build_object('kurs', 100 + (r->>'poang')::int)) into rader from jsonb_array_elements(rader) r;
  perform skriv_marknad('fond', rader);
  assert (select count(*) from marknad) = 10, 'marknaden dubblerades';
  assert (select antal = 10 and bedomda = 10 from marknadslage()), 'marknadsläget räknas fel';
  assert (select count(*) = 10 and max(kurs) = 100 from marknad_historik), 'veckans mätpunkt skrevs över';
  assert (select array_agg(utveckling order by femtedel) from poangens_facit((select facitveckor())))
    = array[95, 75, 55, 35, 15]::numeric[], 'poängens facit räknas fel';
  begin
    perform skriv_marknad('fond', jsonb_path_query_array(rader, '$[0 to 2]'));
    raise exception 'en halv lista godtogs' using errcode = 'P0001';
  exception when invalid_parameter_value then null; end;
  assert (select count(*) from marknad) = 10, 'en avvisad lista raderade den gamla';
end $$;
insert into tips (user_id, omgang, papper, slag, namn, grupp, valuta, kurs, kursdag, vaxelkurs, innehall)
  values (auth.uid(), gen_random_uuid(), '1', 'fond', 'F1', 'G', 'SEK', 100, '2026-12-23', 1, '{}');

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

-- Handel: ett köp, en försäljning, och att båda går att ångra helt.
do $$
declare
  h uuid := '00000000-0000-0000-0000-0000000000f1';
  n uuid := '00000000-0000-0000-0000-0000000000f2';
  bas jsonb := jsonb_build_object('id', gen_random_uuid(), 'date', '2026-02-01', 'account', 'ISK', 'vaxelkurs', 2, 'holding_id', h);
  kop uuid := gen_random_uuid();
  salj uuid := gen_random_uuid();
  allt uuid := gen_random_uuid();
  nytt uuid := gen_random_uuid();
begin
  insert into holdings (id, user_id, kind, name, quantity, avg_cost, currency) values (h, auth.uid(), 'fond', 'Handelsfonden', 10, 100, 'EUR');
  -- 4 000 kr med kursen 2 är 2 000 i papperets valuta.
  for i in 1..2 loop
    perform bokfor_handel(bas || jsonb_build_object('id', kop, 'type', 'kop', 'antal', 10, 'amount', 4000));
  end loop;
  assert (select quantity = 20 and avg_cost = 150 from holdings where id = h), 'köpet gav fel antal eller GAV';
  assert (select anskaffning = 2000 and vinst is null and papper = 'Handelsfonden' from cashflows where id = kop), 'köpraden är fel';

  perform bokfor_handel(bas || jsonb_build_object('id', salj, 'type', 'salj', 'antal', 5, 'amount', 1800));
  assert (select quantity = 15 and avg_cost = 150 from holdings where id = h), 'försäljningen ändrade GAV';
  assert (select vinst = 300 from cashflows where id = salj), 'vinsten är fel';
  begin
    perform bokfor_handel(bas || jsonb_build_object('type', 'salj', 'antal', 16, 'amount', 1));
    raise exception 'gick att sälja mer än man har' using errcode = 'P0001';
  exception when invalid_parameter_value then null; end;

  perform angra_handel(salj);
  assert (select quantity = 20 and avg_cost = 150 from holdings where id = h), 'ångrad försäljning lade inte tillbaka allt';
  perform angra_handel(kop);
  assert (select quantity = 10 and avg_cost = 100 from holdings where id = h), 'ångrat köp lämnade spår';

  perform bokfor_handel(bas || jsonb_build_object('id', allt, 'type', 'salj', 'antal', 10, 'amount', 2500));
  assert not exists (select from holdings where id = h), 'ett tomt innehav låg kvar';
  assert (select holding_id is null and vinst = 500 from cashflows where id = allt), 'raden försvann med innehavet';

  perform bokfor_handel(
    jsonb_build_object('id', nytt, 'date', '2026-02-01', 'account', 'ISK', 'vaxelkurs', 1, 'type', 'kop', 'antal', 3, 'amount', 300),
    jsonb_build_object('id', n, 'kind', 'fond', 'name', 'Nya fonden', 'quantity', 3, 'avg_cost', 100, 'currency', 'SEK', 'account', 'ISK'));
  assert (select quantity = 3 from holdings where id = n), 'det nya innehavet skapades inte';
  perform angra_handel(nytt);
  assert not exists (select from holdings where id = n), 'ett ångrat första köp lämnade innehavet';
  begin
    insert into cashflows (user_id, date, amount, type) values (auth.uid(), '2026-02-01', 1, 'kop');
    raise exception 'ett köp utan antal godtogs' using errcode = 'P0001';
  exception when check_violation then null; end;
  delete from cashflows where id = allt;
end $$;
insert into kapital_historik (user_id, dag, innehav, cash) values (auth.uid(), '2026-02-01', 1, 1);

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
-- Frågor om ett papper: kursen krävs, och bedömningen är en av tre.
insert into fragor (user_id, papper, typ, namn, fraga, svar, bedomning, kurs, valuta)
  values (auth.uid(), '1', 'fond', 'F1', 'Bra?', 'Ja.', 'kop', 100, 'SEK');
do $$ begin
  begin
    update fragor set bedomning = 'kanske';
    raise exception 'en okänd bedömning godtogs' using errcode = 'P0001';
  exception when check_violation then null; end;
end $$;
-- En fråga får en egen tråd, och förslagen är ett objekt.
do $$ begin
  assert (select trad is not null and forslag is null from fragor), 'frågan saknar tråd';
  update fragor set forslag = '{"amne": "kapital", "fragor": ["Varför?"]}';
  begin
    update fragor set forslag = '["Varför?"]';
    raise exception 'förslag i fel form godtogs' using errcode = 'P0001';
  exception when check_violation then null; end;
end $$;
-- Samtalet med Jarvis: en tom fråga är ingen fråga.
insert into samtal (user_id, fraga, svar) values (auth.uid(), 'Hur går det?', 'Bra.');
do $$ begin
  begin
    insert into samtal (user_id, fraga, svar) values (auth.uid(), ' ', 'Bra.');
    raise exception 'en tom fråga godtogs' using errcode = 'P0001';
  exception when check_violation then null; end;
end $$;
-- Biblioteket: trådar och papper ihop, senaste först. Vid en sökning måste varje ord finnas i samtalet.
insert into samtal (user_id, trad, skapad, fraga, svar, belopp) values
  (auth.uid(), '00000000-0000-4000-8000-0000000000d1', '2026-01-01', 'Är indexfonden bäst?', 'Ja, avgiften är låg.', '{}'),
  (auth.uid(), '00000000-0000-4000-8000-0000000000d1', '2026-01-03', 'Och sparkontot?', 'Räntan är {{kapital.totalt}} sämre.', '{"kapital.totalt": 5}'),
  (auth.uid(), '00000000-0000-4000-8000-0000000000d2', '2026-01-02', '100% aktier?', 'Det svänger mer.', '{}');
do $$
declare d1 constant uuid := '00000000-0000-4000-8000-0000000000d1';
begin
  assert (select count(*) from samtalslista('', null, 40)) = 4, 'biblioteket saknar samtal';
  assert (select array_agg(antal order by senast desc) from samtalslista('', '2026-02-01', 40)) = array[2, 1]::bigint[],
    'äldre samtal räknas fel';
  assert (select rubrik = 'Är indexfonden bäst?' and fraga = 'Och sparkontot?' and belopp ? 'kapital.totalt'
    from samtalslista('', '2026-02-01', 1)), 'rubriken är inte den första frågan, eller raden inte den senaste';
  -- Orden får stå i olika frågor. Raden som visas är den med flest av dem.
  assert (select id = d1::text and fraga = 'Är indexfonden bäst?' from samtalslista(' AVGIFT  låg sparkonto', null, 40)),
    'sökningen hittar inte hela samtalet';
  assert (select count(*) from samtalslista('avgift svänger', null, 40)) = 0, 'orden kom ur olika samtal';
  assert (select count(*) from samtalslista('100%', null, 40)) = 1, 'procenttecknet är ett jokertecken';
  assert (select count(*) from samtalslista('kapital', null, 40)) = 0, 'namnet på ett belopp ger träffar';
  assert (select typ = 'fond' and rubrik = 'F1' from samtalslista('f1', null, 40)), 'pappret hittas inte';
  -- Minnet: böjningar räknas som samma ord, det egna samtalet och tomma frågor ger inget.
  assert (select fraga from samtalsminne('Vad kostar indexfonderna?', gen_random_uuid())) = 'Är indexfonden bäst?', 'minnet hittar inte böjningen';
  assert (select count(*) from samtalsminne('indexfonder', d1)) = 0, 'det egna samtalet räknas som ett minne';
  assert (select count(*) from samtalsminne('hur? & | !', d1)) = 0, 'en fråga utan innehåll gav minnen';
  assert (select namn from samtalsminne('F1', d1)) = 'F1', 'minnet når inte frågorna om papper';
end $$;
-- Tankar: en rubrik krävs, och läget är ett av tre.
insert into tankar (user_id, rubrik) values (auth.uid(), 'En tanke');
do $$ begin
  assert (select lage from tankar) = 'ide', 'en ny tanke är inte en idé';
  begin
    insert into tankar (user_id, rubrik) values (auth.uid(), ' ');
    raise exception 'en tanke utan rubrik godtogs' using errcode = 'P0001';
  exception when check_violation then null; end;
  begin
    update tankar set lage = 'annat';
    raise exception 'ett okänt läge godtogs' using errcode = 'P0001';
  exception when check_violation then null; end;
end $$;
create temp table bolag_a as select id from companies;
grant select on bolag_a to authenticated;

set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  begin
    perform synka_hubben((select id from bolag_a), '[{}]', '[{}]');
    raise exception 'B kunde synka utan rätt till hubben' using errcode = 'P0002';
  exception when insufficient_privilege then null; end;
  assert not far_hubben(), 'B får nå hubben';
  begin
    insert into private.hubbehorig values (auth.uid());
    raise exception 'B kunde ge sig själv rätt till hubben' using errcode = 'P0002';
  exception when insufficient_privilege then null; end;
  begin
    perform from private.tillatna;
    raise exception 'B kunde läsa adresslistan' using errcode = 'P0002';
  exception when insufficient_privilege then null; end;
  assert (select count(*) from holdings) + (select count(*) from cashflows) + (select count(*) from konton)
       + (select count(*) from kapital_historik) + (select count(*) from tips) + (select count(*) from marknad)
       + (select count(*) from deals) + (select count(*) from fixed_costs) = 0, 'B ser A:s siffror';
  assert (select count(*) from omvarldsbilder) = 0, 'B ser A:s omvärldsbild';
  assert (select count(*) from companies) = 0, 'B ser A:s bolag';
  assert (select count(*) from banker) = 0, 'B ser A:s banker';
  assert (select count(*) from mal) = 0, 'B ser A:s mål';
  assert (select count(*) from tankar) = 0, 'B ser A:s tankar';
  assert (select count(*) from fragor) = 0, 'B ser A:s frågor';
  assert (select count(*) from samtal) = 0, 'B ser A:s samtal med Jarvis';
  assert (select count(*) from samtalslista('', null, 40)) = 0, 'B ser A:s bibliotek';
  assert (select count(*) from samtalsminne('indexfonden F1', gen_random_uuid())) = 0, 'Jarvis minns A:s samtal åt B';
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

-- Även med rätt till hubben når B bara sina egna bolag.
reset role;
insert into private.hubbehorig values ('00000000-0000-0000-0000-00000000000b');
set role authenticated;
do $$ begin
  assert far_hubben(), 'rätten till hubben syns inte';
  perform synka_hubben((select id from bolag_a), '[{}]', '[{}]');
  raise exception 'B kunde synka A:s bolag' using errcode = 'P0002';
exception when raise_exception then null; end $$;

-- Delade mål: A och B driver samma bolag. Ändringar följer med åt båda hållen, inget annat gör det.
insert into companies (user_id, namn) values (auth.uid(), 'B AB');
do $$ begin
  begin
    insert into private.delade_bolag select id, gen_random_uuid() from companies;
    raise exception 'B kunde dela ett bolag på egen hand' using errcode = 'P0002';
  exception when insufficient_privilege then null; end;
end $$;
insert into mal (user_id, company_id, namn, start, slut, ordervarde) select auth.uid(), id, 'Odelat', '2026-01', '2026-02', 1 from companies;
delete from mal;
reset role;
do $$ begin
  assert (select count(*) from mal) = 1, 'ett odelat mål spreds till A';
end $$;
insert into private.delade_bolag select id, '00000000-0000-0000-0000-0000000000f1' from companies where namn in ('A AB', 'B AB');
update mal set namn = namn;
set role authenticated;
do $$ begin
  assert (select count(*) from mal) = 1, 'A:s mål kom inte till B, eller syns dubbelt';
  assert (select ordervarde = 100 and marginal = 10 and user_id = auth.uid() from mal), 'målet kopierades fel';
  update mal set namn = 'Nytt namn', ordervarde = 200, marginal = null;
  insert into mal (user_id, company_id, namn, start, slut, ordervarde) select auth.uid(), id, 'Tvåan', '2027-07', '2028-06', 5 from companies;
end $$;
set test.uid = '00000000-0000-0000-0000-00000000000a';
do $$ begin
  assert (select string_agg(namn || ordervarde::int || coalesce(marginal::text, '-'), ',' order by start) from mal)
    = 'Nytt namn200-,Tvåan5-', 'B:s ändringar nådde inte A';
  delete from mal where namn = 'Tvåan';
end $$;
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  assert (select count(*) from mal) = 1, 'ett borttaget mål låg kvar hos B';
  assert (select count(*) from deals) + (select count(*) from fixed_costs) + (select count(*) from holdings) = 0, 'delningen visar mer än målen';
end $$;
-- Tar B bort sitt bolag är A:s mål kvar.
delete from companies;
reset role;
do $$ begin
  assert (select count(*) from mal) = 1, 'ett raderat bolag tog med sig den andras mål';
end $$;
set role authenticated;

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
-- Det simulerade kontot: ett per person, och det som hänt går inte att skriva om.
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000a';
set test.aal = 'aal2';
insert into algoritmkonton (user_id) values (auth.uid());
do $$
declare
  v_kop jsonb := '[{"papper":"5269","typ":"aktie","namn":"X","valuta":"SEK","belopp":300,"stopp":12,"motiv":{"tes":"t"}}]';
  v_omgang jsonb := '{"version":1,"modell":"m","innehall":{},"underlag":"u","kostnad":1.5}';
  v_id uuid;
  v_fel text;
  v_sql text;
begin
  perform skriv_algoritmomgang(v_omgang, v_kop, '[]', '2026-12-25');
  assert (select senaste from algoritmkonton) = '2026-12-25', 'omgången märkte inte kontot';
  select id into v_id from algoritmposter;
  update algoritmposter set status = 'oppen', kop_dag = '2026-12-28', kop_kurs = 100, kop_vaxel = 0.1, kop_avgift = 1, antal = 20;
  foreach v_sql in array array[
    'insert into algoritmkonton (user_id) values (auth.uid())',
    'update algoritmkonton set start = 5000',
    'update algoritmposter set kop_kurs = 50',
    'update algoritmposter set antal = 40',
    'update algoritmposter set stopp = 50',
    'update algoritmposter set motiv = ''{}''',
    'update algoritmposter set status = ''vantar'', kop_dag = null, kop_kurs = null, kop_vaxel = null, kop_avgift = null, antal = null',
    'update algoritmposter set status = ''stangd''',
    'update algoritmomgangar set kostnad = 0',
    'delete from algoritmposter',
    'delete from algoritmomgangar',
    'delete from algoritmkonton'
  ] loop
    begin
      execute v_sql;
      v_fel := v_sql;
    exception when others then v_fel := null;
    end;
    assert v_fel is null, format('gick igenom: %s', v_fel);
  end loop;
  -- Samma papper kan inte köpas två gånger, och en omgång som faller lämnar inget efter sig.
  begin
    perform skriv_algoritmomgang(v_omgang, v_kop, '[]', '2026-12-29');
    v_fel := 'dubbelt innehav';
  exception when unique_violation then v_fel := null;
  end;
  assert v_fel is null and (select count(*) from algoritmomgangar) = 1, 'dubbelt innehav eller halv omgång';
  perform skriv_algoritmomgang(v_omgang, '[]', jsonb_build_array(jsonb_build_object('id', v_id, 'motiv', 'Klar.')), '2026-12-29');
  update algoritmposter set status = 'stangd', salj_dag = '2026-12-30', salj_kurs = 110, salj_vaxel = 0.1, salj_avgift = 1, salj_orsak = 'beslut';
  begin
    update algoritmposter set salj_kurs = 200;
    v_fel := 'såld';
  exception when others then v_fel := null;
  end;
  assert v_fel is null, 'en såld affär gick att ändra';
end $$;
-- Betygen och avstämningen: skrivs med omgången, mäts en gång och går sedan inte att röra.
do $$
declare
  v_omgang jsonb := '{"version":4,"modell":"m","innehall":{},"underlag":"u","kostnad":1}';
  v_betyg jsonb := '[{"papper":"5269","namn":"X","valuta":"SEK","sannolikhet":60,"poang":80,"skal":"trend"}]';
  v_post uuid := (select id from algoritmposter);
  v_facit jsonb := jsonb_build_array(jsonb_build_object('post', v_post, 'utfall', 'slog_in', 'varfor', 'v', 'lardom', 'l', 'mot_index', 2));
  v_id uuid;
  v_fel text;
  v_sql text;
begin
  perform skriv_algoritmomgang(v_omgang, '[]', '[]', current_date - 10, v_betyg, v_facit);
  select id into v_id from algoritmbetyg;
  assert (select count(*) from algoritmfacit) = 1, 'avstämningen sparades inte';
  assert mat_algoritmbetyg(jsonb_build_array(jsonb_build_object('id', v_id, 'utfall_7', 3))) = 1, 'utfallet sparades inte';
  perform mat_algoritmbetyg(jsonb_build_array(jsonb_build_object('id', v_id, 'utfall_7', 99)));
  assert (select utfall_7 from algoritmbetyg) = 3, 'ett mätt utfall skrevs över';
  foreach v_sql in array array[
    'update algoritmbetyg set utfall_7 = 50',
    'update algoritmbetyg set utfall_7 = null',
    'update algoritmbetyg set utfall_28 = 5',
    'update algoritmbetyg set sannolikhet = 90',
    'update algoritmfacit set lardom = ''annat''',
    'delete from algoritmbetyg',
    'delete from algoritmfacit',
    -- Samma affär stäms av en gång, och en omgång som faller lämnar inget efter sig.
    format('select skriv_algoritmomgang(%L, ''[]'', ''[]'', current_date, ''[]'', %L)', v_omgang, v_facit),
    format('select skriv_algoritmomgang(%L, ''[]'', ''[]'', current_date, ''[]'', %L)', v_omgang, jsonb_set(v_facit, '{0,post}', to_jsonb(gen_random_uuid())))
  ] loop
    begin
      execute v_sql;
      v_fel := v_sql;
    exception when others then v_fel := null;
    end;
    assert v_fel is null, format('gick igenom: %s', v_fel);
  end loop;
  assert (select count(*) from algoritmomgangar) = 3, 'en halv omgång blev kvar';
end $$;
-- Den breda granskningen: ett försök per dag, betygen och utfallen skrivs en gång.
do $$
declare
  v_id uuid;
  v_sql text;
  v_fel text;
begin
  v_id := ta_algoritmbredd(current_date - 10, true);
  assert v_id is not null, 'den första fick inte köra';
  assert ta_algoritmbredd(current_date - 10, true) is null and ta_algoritmbredd(current_date - 10, false) is null, 'två fick köra samtidigt';
  update algoritmbredd set status = 'fel', kostnad = 0.1;
  assert ta_algoritmbredd(current_date - 10, true) is null, 'en automatisk fick ett försök till';
  assert ta_algoritmbredd(current_date - 10, false) = v_id, 'det gick inte att försöka om för hand';
  update algoritmbredd set status = 'klar', rader = '[["5269","SEK",[60,62],80]]', modell = 'm', kostnad = 0.2;
  assert ta_algoritmbredd(current_date - 10, false) is null, 'en klar granskning gick att köra om';
  update algoritmbredd set utfall_7 = '{"5269": 1.5}';
  foreach v_sql in array array[
    'update algoritmbredd set rader = ''[]''',
    'update algoritmbredd set status = ''fel'', rader = null',
    'update algoritmbredd set kostnad = 0',
    'update algoritmbredd set utfall_7 = ''{}''',
    'update algoritmbredd set utfall_7 = null',
    'update algoritmbredd set utfall_28 = ''{}''',
    'update algoritmbredd set dag = current_date',
    'insert into algoritmbredd (user_id, dag, rader, status) values (auth.uid(), current_date, ''[]'', ''klar'')',
    'insert into algoritmbredd (user_id, dag) values (''00000000-0000-0000-0000-00000000000b'', current_date)',
    'delete from algoritmbredd'
  ] loop
    begin
      execute v_sql;
      v_fel := v_sql;
    exception when others then v_fel := null;
    end;
    assert v_fel is null, format('gick igenom: %s', v_fel);
  end loop;
end $$;
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  assert (select count(*) from algoritmbredd) = 0, 'B ser A:s breda granskning';
  assert (select count(*) from algoritmposter) + (select count(*) from algoritmkonton) + (select count(*) from algoritmomgangar)
    + (select count(*) from algoritmbetyg) + (select count(*) from algoritmfacit) = 0, 'B ser A:s simulerade konto';
end $$;
reset test.aal;
reset test.uid;
reset role;

set role anon;
do $$ begin
  assert vaken(), 'pingen fungerar inte';
  assert not has_function_privilege('synka_hubben(uuid, jsonb, jsonb)', 'execute'), 'anonym får synka';
  assert not has_function_privilege('far_hubben()', 'execute'), 'anonym får fråga om hubben';
  assert not has_function_privilege('bokfor_handel(jsonb, jsonb)', 'execute'), 'anonym får bokföra köp';
  assert not has_function_privilege('angra_handel(uuid)', 'execute'), 'anonym får ångra köp';
  assert not has_function_privilege('skriv_marknad(papper_slag, jsonb)', 'execute'), 'anonym får skriva marknaden';
  assert not has_function_privilege('poangens_facit(date)', 'execute'), 'anonym får läsa facit';
  assert not has_function_privilege('skriv_algoritmomgang(jsonb, jsonb, jsonb, date, jsonb, jsonb)', 'execute'), 'anonym får skriva omgångar';
  assert not has_function_privilege('ta_algoritmbredd(date, boolean)', 'execute'), 'anonym får starta en granskning';
  assert not has_function_privilege('mat_algoritmbetyg(jsonb)', 'execute'), 'anonym får skriva utfall';
  assert not has_function_privilege('samtalslista(text, timestamptz, integer)', 'execute'), 'anonym får läsa biblioteket';
  assert not has_function_privilege('samtalsminne(text, uuid)', 'execute'), 'anonym får läsa minnet';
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
