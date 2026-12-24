-- Pengarna in, köpen och cashen hänger ihop. Ett köp drar av cash och ökar
-- innehavet i samma svep, och går att ångra lika helt.

alter type cashflow_type add value 'kop';
alter type cashflow_type add value 'salj';

-- När beloppet skrevs in. Rader från samma dag räknas bara om de lagts in efteråt:
-- annars är de redan med i det belopp som skrevs.
alter table konton add column saldo_satt timestamptz not null default now();

alter table cashflows
  add column skapad      timestamptz not null default now(),
  -- Säljs allt försvinner innehavet men raden ligger kvar, med papperets namn.
  add column holding_id  uuid references holdings (id) on delete set null,
  add column papper      text,
  add column antal       numeric(18, 6) check (antal > 0),
  -- Vad andelarna kostade, i papperets valuta. Behövs för att kunna ångra.
  add column anskaffning numeric(18, 6) check (anskaffning >= 0),
  -- Kronor, bara på en försäljning.
  add column vinst       numeric(14, 2),
  add constraint cashflows_handel check (
    (type::text in ('kop', 'salj')) = (antal is not null)
    and (antal is null) = (anskaffning is null)
    and (antal is null) = (papper is null)
    and (type::text = 'salj') = (vinst is not null)
  );
create index on cashflows (holding_id);

-- Portföljens värde per dag, skrivet när appen är öppen. Det insatta räknas ur
-- raderna i stället, så att en insättning som läggs in i efterhand syns bakåt.
create table kapital_historik (
  id      uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  dag     date not null,
  innehav numeric(16, 2) not null,
  cash    numeric(16, 2) not null,
  unique (user_id, dag)
);
alter table kapital_historik enable row level security;
alter table kapital_historik force row level security;
create policy kapital_historik_agare on kapital_historik
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy kapital_historik_tvafaktor on kapital_historik
  as restrictive for all to authenticated
  using ((select private.tvafaktor_ok()))
  with check ((select private.tvafaktor_ok()));
revoke all on kapital_historik from anon;
revoke truncate on kapital_historik from authenticated;

-- Bokför ett köp eller en försäljning. `p_nytt` är ett innehav som inte fanns.
-- Samma id en gång till gör ingenting, så ett nytt försök efter ett avbrott är ofarligt.
create function bokfor_handel(p_flode jsonb, p_nytt jsonb default null) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_uid   uuid := (select auth.uid());
  f       public.cashflows;
  h       public.holdings;
  v_fx    numeric := (p_flode ->> 'vaxelkurs')::numeric;
begin
  f := jsonb_populate_record(null::public.cashflows, p_flode);
  f.user_id := v_uid;
  if exists (select from public.cashflows where id = f.id) then return; end if;
  if f.type::text not in ('kop', 'salj') or not coalesce(f.antal > 0 and f.amount > 0 and v_fx > 0, false) then
    raise exception 'Köpet saknar antal eller belopp.' using errcode = '22023';
  end if;

  if p_nytt is not null then
    if f.type::text <> 'kop' then
      raise exception 'Ett nytt innehav kan bara köpas.' using errcode = '22023';
    end if;
    h := jsonb_populate_record(null::public.holdings, p_nytt);
    insert into public.holdings
      (id, user_id, kind, name, ticker, isin, quantity, avg_cost, last_price, last_price_at, currency,
       account, konto_id, tags, borsapi_id, borsapi_namn, borsapi_uppdaterad)
    values
      (h.id, v_uid, h.kind, h.name, h.ticker, h.isin, h.quantity, h.avg_cost, h.last_price, h.last_price_at,
       h.currency, h.account, h.konto_id, coalesce(h.tags, '{}'), h.borsapi_id, h.borsapi_namn, h.borsapi_uppdaterad)
    returning * into h;
    f.antal := h.quantity;
    f.anskaffning := h.quantity * h.avg_cost;
    f.vinst := null;
  else
    select * into h from public.holdings where id = f.holding_id and user_id = v_uid for update;
    if not found then
      raise exception 'Innehavet finns inte längre.' using errcode = '22023';
    end if;
    if f.type::text = 'kop' then
      f.anskaffning := f.amount / v_fx;
      f.vinst := null;
      update public.holdings
        set quantity = h.quantity + f.antal,
            avg_cost = (h.quantity * h.avg_cost + f.anskaffning) / (h.quantity + f.antal),
            konto_id = coalesce(h.konto_id, f.konto_id)
        where id = h.id;
    else
      if f.antal > h.quantity then
        raise exception 'Du har bara % andelar att sälja.', trim_scale(h.quantity) using errcode = '22023';
      end if;
      f.anskaffning := f.antal * h.avg_cost;
      f.vinst := f.amount - f.anskaffning * v_fx;
      update public.holdings
        set quantity = h.quantity - f.antal, konto_id = coalesce(h.konto_id, f.konto_id)
        where id = h.id and h.quantity > f.antal;
    end if;
  end if;

  insert into public.cashflows
    (id, user_id, date, amount, type, account, konto_id, note, skapad, holding_id, papper, antal, anskaffning, vinst)
  values
    (f.id, v_uid, f.date, f.amount, f.type, f.account, f.konto_id, f.note, coalesce(f.skapad, now()), h.id, h.name,
     f.antal, f.anskaffning, f.vinst);

  if f.type::text = 'salj' and f.antal = h.quantity then
    delete from public.holdings where id = h.id;
  end if;
end $$;

-- Tar bort raden och lägger tillbaka innehavet som det var.
create function angra_handel(p_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  f     public.cashflows;
  h     public.holdings;
begin
  select * into f from public.cashflows where id = p_id and user_id = v_uid and antal is not null for update;
  if not found then return; end if;
  select * into h from public.holdings where id = f.holding_id and user_id = v_uid for update;

  if h.id is not null and f.type::text = 'salj' then
    update public.holdings
      set quantity = h.quantity + f.antal,
          avg_cost = (h.quantity * h.avg_cost + f.anskaffning) / (h.quantity + f.antal)
      where id = h.id;
  elsif h.id is not null and h.quantity < f.antal then
    raise exception 'En del av köpet är redan sålt. Ta bort försäljningen först.' using errcode = '22023';
  elsif h.id is not null and h.quantity = f.antal then
    delete from public.holdings where id = h.id;
  elsif h.id is not null then
    update public.holdings
      set quantity = h.quantity - f.antal,
          avg_cost = greatest(0, (h.quantity * h.avg_cost - f.anskaffning) / (h.quantity - f.antal))
      where id = h.id;
  end if;
  delete from public.cashflows where id = p_id;
end $$;

revoke all on function bokfor_handel(jsonb, jsonb), angra_handel(uuid) from public, anon;
grant execute on function bokfor_handel(jsonb, jsonb), angra_handel(uuid) to authenticated;
