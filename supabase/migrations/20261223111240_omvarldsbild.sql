-- Senaste omvärldsbilden, en rad per användare. Den tar en minut och kostar
-- pengar att ta fram, så servern sparar den: tappar telefonen anslutningen
-- ligger svaret kvar här.
create table omvarldsbilder (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  text     text not null,
  kallor   jsonb not null default '[]',
  avkortad boolean not null default false,
  skapad   timestamptz not null default now()
);

alter table omvarldsbilder enable row level security;
alter table omvarldsbilder force row level security;

create policy omvarldsbilder_agare on omvarldsbilder
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy omvarldsbilder_tvafaktor on omvarldsbilder
  as restrictive for all to authenticated
  using ((select private.tvafaktor_ok()))
  with check ((select private.tvafaktor_ok()));
