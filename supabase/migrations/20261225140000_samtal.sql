-- Samtalet med Jarvis. En rad per fråga, skriven när svaret är klart.
create table samtal (
  id      uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  skapad  timestamptz not null default now(),
  fraga   text not null check (length(btrim(fraga)) between 1 and 1500),
  -- Modellen skriver namnet på ett belopp, {{kapital.totalt}}, aldrig kronorna.
  svar    text not null,
  -- Beloppen som svaret använder, som de var då.
  belopp  jsonb not null default '{}',
  kallor  jsonb not null default '[]'
);
create index samtal_senaste on samtal (user_id, skapad desc);

alter table samtal enable row level security;
alter table samtal force row level security;
create policy samtal_agare on samtal for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy samtal_tvafaktor on samtal as restrictive for all to authenticated
  using ((select private.tvafaktor_ok())) with check ((select private.tvafaktor_ok()));
revoke all on samtal from anon;
revoke truncate on samtal from authenticated;
