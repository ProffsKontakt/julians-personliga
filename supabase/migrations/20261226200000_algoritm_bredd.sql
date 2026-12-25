-- Den breda granskningen: några hundra aktier får betyg varje dag, och de högsta går vidare till sökningarna.
-- En rad per dag. Raderna är [papper, valuta, betyg, poäng], och utfallet är procentenheter mot världsindex per papper.
create table algoritmbredd (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  dag         date not null,
  skapad      timestamptz not null default now(),
  -- 'kor' är låset, 'fel' går att försöka om för hand samma dag.
  status      text not null default 'kor' check (status in ('kor', 'klar', 'fel')),
  kors_sedan  timestamptz not null default now(),
  modell      text,
  -- Även det som ett misslyckat försök kostat.
  kostnad     numeric not null default 0 check (kostnad >= 0),
  rader       jsonb check (jsonb_typeof(rader) = 'array'),
  utfall_7    jsonb check (jsonb_typeof(utfall_7) = 'object'),
  utfall_28   jsonb check (jsonb_typeof(utfall_28) = 'object'),
  utfall_84   jsonb check (jsonb_typeof(utfall_84) = 'object'),
  unique (user_id, dag),
  check ((status = 'klar') = (rader is not null))
);

create function private.las_algoritmbredd() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.rader is not null
     and (new.rader, new.modell, new.kostnad, new.status) is distinct from (old.rader, old.modell, old.kostnad, old.status) then
    raise exception 'Betygen är satta och går inte att ändra.';
  end if;
  if (old.utfall_7 is not null and new.utfall_7 is distinct from old.utfall_7)
     or (old.utfall_28 is not null and new.utfall_28 is distinct from old.utfall_28)
     or (old.utfall_84 is not null and new.utfall_84 is distinct from old.utfall_84) then
    raise exception 'Utfallet är redan mätt och går inte att ändra.';
  end if;
  if (new.utfall_7 is not null and (new.rader is null or current_date <= old.dag + 7))
     or (new.utfall_28 is not null and (new.rader is null or current_date <= old.dag + 28))
     or (new.utfall_84 is not null and (new.rader is null or current_date <= old.dag + 84)) then
    raise exception 'Tiden har inte gått än.';
  end if;
  return new;
end $$;
create trigger algoritmbredd_las before update on algoritmbredd
  for each row execute function private.las_algoritmbredd();

alter table algoritmbredd enable row level security;
alter table algoritmbredd force row level security;
create policy algoritmbredd_agare on algoritmbredd for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy algoritmbredd_tvafaktor on algoritmbredd as restrictive for all to authenticated
  using ((select private.tvafaktor_ok())) with check ((select private.tvafaktor_ok()));
revoke all on algoritmbredd from anon;
revoke truncate, delete, update, insert on algoritmbredd from authenticated;
grant insert (user_id, dag) on algoritmbredd to authenticated;
grant update (status, kors_sedan, modell, kostnad, rader, utfall_7, utfall_28, utfall_84) on algoritmbredd to authenticated;

-- Den som får ett id kör dagens granskning. En automatisk får bara ett försök per dag, annars kostar
-- ett fel pengar varje gång appen öppnas.
create function ta_algoritmbredd(p_dag date, p_auto boolean) returns uuid
language sql security invoker set search_path = '' as $$
  insert into public.algoritmbredd as b (user_id, dag) values ((select auth.uid()), p_dag)
  on conflict (user_id, dag) do update set status = 'kor', kors_sedan = now()
    where not p_auto and (b.status = 'fel' or (b.status = 'kor' and b.kors_sedan < now() - interval '6 minutes'))
  returning id;
$$;
revoke all on function ta_algoritmbredd(date, boolean) from public, anon;
grant execute on function ta_algoritmbredd(date, boolean) to authenticated;
