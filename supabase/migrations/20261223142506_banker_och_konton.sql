-- Banker och konton under Kapital. Kontotypen i holdings.account och
-- cashflows.account är kvar: den gäller rader som ännu inte pekar på ett konto.
create table banker (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  namn       text not null check (btrim(namn) <> ''),
  created_at timestamptz not null default now(),
  unique (user_id, namn)
);

create table konton (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  bank_id    uuid not null references banker (id) on delete cascade,
  namn       text not null check (btrim(namn) <> ''),
  typ        account_type not null,
  created_at timestamptz not null default now(),
  unique (bank_id, namn)
);
create index on konton (user_id);

-- Försvinner ett konto ligger innehaven och insättningarna kvar, utan konto.
alter table holdings
  add column konto_id uuid references konton (id) on delete set null;
alter table cashflows
  add column konto_id uuid references konton (id) on delete set null,
  add column till_konto_id uuid references konton (id) on delete set null;
create index on holdings (konto_id);
create index on cashflows (konto_id);
create index on cashflows (till_konto_id);

alter type cashflow_type add value 'ranta';
alter type cashflow_type add value 'skatt';
alter type cashflow_type add value 'overforing';

-- Som text: ett nytt enumvärde får inte användas i samma transaktion.
alter table cashflows
  add constraint cashflows_mottagarkonto check (
    till_konto_id is null or (type::text = 'overforing' and till_konto_id is distinct from konto_id)
  );

alter table banker enable row level security;
alter table banker force row level security;
alter table konton enable row level security;
alter table konton force row level security;

create policy banker_agare on banker
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy banker_tvafaktor on banker
  as restrictive for all to authenticated
  using ((select private.tvafaktor_ok()))
  with check ((select private.tvafaktor_ok()));

create policy konton_agare on konton
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy konton_tvafaktor on konton
  as restrictive for all to authenticated
  using ((select private.tvafaktor_ok()))
  with check ((select private.tvafaktor_ok()));
