-- Fyra förslag på följdfrågor sparas med svaret: {"amne": "foretag", "fragor": ["…"]}.
-- Tomt tills de är skrivna, och för svar från tiden före den här migrationen.
alter table samtal add column forslag jsonb check (jsonb_typeof(forslag) = 'object');
alter table fragor add column forslag jsonb check (jsonb_typeof(forslag) = 'object');

-- En fråga om ett papper och dess följdfrågor delar `trad`. Gamla frågor blir var sin tråd,
-- och förvalet gör att en telefon med den gamla sidan öppen fortfarande kan spara.
alter table fragor add column trad uuid not null default gen_random_uuid();
