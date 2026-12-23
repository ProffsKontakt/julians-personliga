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
    assert exists (select from pg_policies where schemaname = 'public' and tablename = t.relname),
      format('%s saknar policy', t.relname);
    assert not exists (
      select from pg_policies where schemaname = 'public' and tablename = t.relname
        and (qual not like '%auth.uid()%' or with_check not like '%auth.uid()%'
             or with_check is null or roles <> '{authenticated}')),
      format('%s har en policy som inte låser till ägaren', t.relname);
  end loop;
  assert (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') >= 11,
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

set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  assert (select count(*) from companies) = 0, 'B ser A:s bolag';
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

reset test.uid;
set role anon;
do $$ begin
  assert (select count(*) from companies) = 0, 'anonym ser bolag';
  begin
    insert into companies (user_id, namn) values ('00000000-0000-0000-0000-00000000000a', 'X');
    raise exception 'anonym kunde skriva' using errcode = 'P0001';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
