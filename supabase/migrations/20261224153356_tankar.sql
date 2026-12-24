-- Tankeboarden: idéer ägaren skriver ned, och hur långt de har kommit.
create table tankar (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  rubrik     text not null check (btrim(rubrik) <> ''),
  anteckning text check (btrim(anteckning) <> ''),
  lage       text not null default 'ide' check (lage in ('ide', 'pagar', 'klar')),
  created_at timestamptz not null default now()
);
create index on tankar (user_id);

alter table tankar enable row level security;
alter table tankar force row level security;
revoke all on tankar from anon;
revoke truncate on tankar from authenticated;

create policy tankar_agare on tankar
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy tankar_tvafaktor on tankar
  as restrictive for all to authenticated
  using ((select private.tvafaktor_ok()))
  with check ((select private.tvafaktor_ok()));
