-- Biblioteket: varje samtal med Jarvis är en egen tråd. Raderna i en tråd delar `trad`.
-- Förvalet gör att en telefon med den gamla sidan öppen fortfarande kan spara.
alter table samtal add column trad uuid not null default gen_random_uuid();
create index samtal_trad on samtal (user_id, trad, skapad desc);

-- Alla samtal, även frågorna om papper, senaste först. Vid en sökning måste varje ord
-- finnas någonstans i samtalet, och frågan och svaret kommer från raden som passar bäst.
-- Körs som den inloggade, så radnivåsäkerheten avgör vad som syns.
create function samtalslista(p_sok text, p_fore timestamptz, p_antal integer)
returns table (
  sort text, id text, typ text, rubrik text, antal bigint, senast timestamptz,
  fraga text, svar text, belopp jsonb
)
language sql stable security invoker set search_path = '' as $$
  with ord as (
    select array(select lower(o) from regexp_split_to_table(coalesce(p_sok, ''), '\s+') o where o <> '') as alla
  ),
  rader as (
    select 'jarvis' as sort, s.trad::text as id, null::text as typ, null::text as namn,
           s.skapad, s.fraga, s.svar, s.belopp,
           -- Namnen på beloppen syns aldrig, så de ska inte heller ge träffar.
           lower(s.fraga || ' ' || regexp_replace(s.svar, '\{\{[^}]*\}\}', '', 'g')) as text
      from public.samtal s
    union all
    select 'papper', f.papper, f.typ, f.namn, f.skapad, f.fraga, f.svar, '{}'::jsonb,
           lower(f.namn || ' ' || f.fraga || ' ' || f.svar)
      from public.fragor f
  ),
  -- Sidan väljs ut först, så att raderna bara slås upp för de samtal som visas.
  valda as (
    select r.sort, r.id, count(*) as antal, max(r.skapad) as senast
      from rader r cross join ord
     group by r.sort, r.id, ord.alla
    having (p_fore is null or max(r.skapad) < p_fore)
       and not exists (select 1 from unnest(ord.alla) o where position(o in string_agg(r.text, ' ')) = 0)
     order by max(r.skapad) desc, r.id
     limit least(greatest(p_antal, 1), 100)
  )
  select v.sort, v.id, b.typ,
         coalesce(b.namn, (select r.fraga from rader r where r.sort = v.sort and r.id = v.id order by r.skapad limit 1)),
         v.antal, v.senast, b.fraga, b.svar, b.belopp
    from valda v
   cross join ord
   cross join lateral (
     select r.* from rader r
      where r.sort = v.sort and r.id = v.id
      order by (select count(*) from unnest(ord.alla) o where position(o in r.text) > 0) desc, r.skapad desc
      limit 1
   ) b
   order by v.senast desc, v.id
$$;

-- Det Jarvis minns: de tre äldre svaren som ligger närmast frågan, ur andra samtal.
create function samtalsminne(p_fraga text, p_trad uuid)
returns table (skapad timestamptz, namn text, fraga text, svar text)
language sql stable security invoker set search_path = '' as $$
  with sok as (
    -- plainto_tsquery kräver alla ord. Här räcker ett, och flest träffar kommer först.
    select replace(plainto_tsquery('pg_catalog.swedish', p_fraga)::text, ' & ', ' | ')::tsquery as q
  ),
  rader as (
    select s.skapad, null::text as namn, s.fraga, s.svar,
           to_tsvector('pg_catalog.swedish', s.fraga || ' ' || regexp_replace(s.svar, '\{\{[^}]*\}\}', '', 'g')) as v
      from public.samtal s where s.trad <> p_trad
    union all
    select f.skapad, f.namn, f.fraga, f.svar,
           to_tsvector('pg_catalog.swedish', f.namn || ' ' || f.fraga || ' ' || f.svar)
      from public.fragor f
  )
  select r.skapad, r.namn, r.fraga, r.svar
    from rader r cross join sok
   where r.v @@ sok.q
   order by ts_rank(r.v, sok.q, 1) desc, r.skapad desc
   limit 3
$$;

revoke all on function samtalslista(text, timestamptz, integer) from public, anon;
revoke all on function samtalsminne(text, uuid) from public, anon;
grant execute on function samtalslista(text, timestamptz, integer) to authenticated;
grant execute on function samtalsminne(text, uuid) to authenticated;
