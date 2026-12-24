-- Cash som ligger på ett konto, inskriven för hand. Null: okänt, inte noll.
-- Datumet säger när beloppet stämde. Det räknas aldrig om av köp eller insättningar.
alter type account_type add value 'SPAR';

alter table konton
  add column saldo     numeric(14, 2) check (saldo >= 0),
  add column saldo_per date,
  add constraint konton_saldo_datum check ((saldo is null) = (saldo_per is null));
