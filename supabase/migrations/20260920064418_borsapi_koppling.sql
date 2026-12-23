-- Kopplar ett innehav till ett riktigt bolag hos BörsAPI.
--
-- Utan den här kopplingen är "Investor B" bara en textsträng användaren skrivit.
-- Med den går det att hämta rapportkalender, insynshandel och blankning för
-- exakt rätt bolag — och stavfel i namnet slutar spela roll.
alter table holdings
  add column borsapi_id uuid,
  add column borsapi_namn text,
  add column borsapi_uppdaterad timestamptz;

comment on column holdings.borsapi_id is
  'Bolagets UUID hos borsapi.se. Null för innehav utan svensk notering (fonder, utländska aktier).';

create index on holdings (borsapi_id) where borsapi_id is not null;
