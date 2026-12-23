-- Det minsta av Supabase som migrationerna förutsätter. Bara för test.
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if not exists (select from pg_roles where rolname = r) then
      execute format('create role %I nologin', r);
    end if;
  end loop;
end $$;

create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;

create function auth.jwt() returns jsonb language sql stable
  as $$ select jsonb_build_object('aal', current_setting('test.aal', true)) $$;
create table auth.mfa_factors (user_id uuid references auth.users (id), status text);

create schema storage;
create table storage.buckets (id text primary key, name text not null, public boolean,
  file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text
);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable
  as $$ select (string_to_array(name, '/'))[1:cardinality(string_to_array(name, '/')) - 1] $$;

grant usage on schema public, auth, storage to anon, authenticated;
grant all on storage.objects to anon, authenticated;
-- Som i Supabase: rollerna får allt på nya tabeller, och RLS är det enda skyddet.
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
