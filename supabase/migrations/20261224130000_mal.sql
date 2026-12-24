-- Mål per bolag och räkenskapsår. Perioden är fri: ett förlängt år är också ett år.
create table mal (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  company_id uuid not null references companies (id) on delete cascade,
  namn       text not null check (btrim(namn) <> ''),
  -- Första och sista månaden, som 'YYYY-MM'.
  start      text not null check (start ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  slut       text not null check (slut ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  ordervarde numeric(14, 2) not null check (ordervarde > 0),
  -- Resultat i procent av ordervärdet. Null: inget marginalmål satt.
  marginal   numeric(5, 2) check (marginal > 0 and marginal < 100),
  created_at timestamptz not null default now(),
  check (slut >= start),
  unique (company_id, namn)
);
create index on mal (user_id);

alter table mal enable row level security;
alter table mal force row level security;

create policy mal_agare on mal
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy mal_tvafaktor on mal
  as restrictive for all to authenticated
  using ((select private.tvafaktor_ok()))
  with check ((select private.tvafaktor_ok()));
