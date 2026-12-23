-- ------------------------------------------------------------------
-- Kvittobilder i Storage, samma ägarregel
-- ------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('kvitton', 'kvitton', false)
on conflict (id) do nothing;

-- Sökvägen är <user_id>/<filnamn>. Första mappnivån avgör ägarskapet.
create policy "kvitton_agare" on storage.objects
  for all
  to authenticated
  using (
    bucket_id = 'kvitton'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'kvitton'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
