-- Frågorna om ett papper och modellens svar. Raden skrivs när svaret är klart,
-- så att det finns kvar även om telefonen låstes under tiden.
create table fragor (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references auth.users (id) on delete cascade,
  skapad    timestamptz not null default now(),
  -- Avanzas nummer på pappret, och vad det är för sort.
  papper    text not null check (papper ~ '^[0-9]{1,12}$'),
  typ       text not null check (typ in ('aktie', 'etf', 'fond')),
  namn      text not null,
  fraga     text not null check (length(btrim(fraga)) between 1 and 1500),
  svar      text not null,
  -- Bara när frågan gällde om det är läge att köpa.
  bedomning text check (bedomning in ('kop', 'vanta', 'avsta')),
  -- Kursen då, så att en bedömning går att hålla mot det som hände sedan.
  kurs      numeric not null check (kurs > 0),
  valuta    text not null,
  kallor    jsonb not null default '[]'
);
create index fragor_papper on fragor (user_id, papper, skapad desc);
create index fragor_senaste on fragor (user_id, skapad desc);

alter table fragor enable row level security;
alter table fragor force row level security;
create policy fragor_agare on fragor for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy fragor_tvafaktor on fragor as restrictive for all to authenticated
  using ((select private.tvafaktor_ok())) with check ((select private.tvafaktor_ok()));
revoke all on fragor from anon;
revoke truncate on fragor from authenticated;
