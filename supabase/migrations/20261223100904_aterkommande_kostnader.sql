-- Fasta kostnader som löper varje månad utan att skrivas in på nytt.
--
-- En återkommande kostnad är en rad: `manad` är första månaden och `slutar`
-- den sista, eller null när den löper tills vidare. Befintliga rader gäller
-- fortfarande bara sin egen månad.

alter table fixed_costs
  add column aterkommer boolean not null default false,
  add column slutar text;

alter table fixed_costs
  add constraint fixed_costs_slutar_foljer_aterkommer check (
    slutar is null
    or (aterkommer and slutar ~ '^\d{4}-(0[1-9]|1[0-2])$' and slutar >= manad)
  );
