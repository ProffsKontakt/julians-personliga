import assert from 'node:assert/strict';
import test from 'node:test';
import { summarize } from '../lib/analytics.ts';
import { avkastning, glomdInsattning, insattPerManad, vardekurva } from '../lib/sparande.ts';

const FX = { SEK: 1, USD: 10, EUR: 11, NOK: 1, DKK: 1.5 };
const IDAG = '2026-12-24';
const rad = (type, amount, date, extra) => ({ id: `${type}${date}`, type, amount, date, account: 'ISK', skapad: date, ...extra });
const innehav = (kostat, varde) => ({ id: 'h', kind: 'fond', name: 'F', quantity: 1, avgCost: kostat, lastPrice: varde, currency: 'SEK', tags: [] });
const rakna = (h, cash, floden, okanda = 0) =>
  avkastning(summarize(h, floden, FX), { summa: cash, kanda: 1, okanda }, floden, IDAG);

test('vinsten på egna pengar räknas när insättningarna förklarar det som ägs', () => {
  const a = rakna([innehav(25_000, 27_000)], 5_000, [rad('insattning', 30_000, '2026-10-15')]);
  assert.equal(a.stammer, true);
  assert.equal(a.vinst, 2_000);
  assert.ok(Math.abs(a.procent - 6.667) < 0.01);
});

test('saknas insättningar visas glappet, inte en påhittad vinst', () => {
  const a = rakna([innehav(25_000, 27_000)], 5_000, [rad('insattning', 10_000, '2026-10-15')]);
  assert.equal(a.stammer, false);
  assert.equal(a.glapp, 20_000);
  // Insatt men inte köpt för: då syns pengarna ingenstans.
  assert.equal(rakna([], 0, [rad('insattning', 10_000, '2026-10-15')]).glapp, -10_000);
  assert.equal(rakna([innehav(10_000, 10_000)], 0, [rad('insattning', 10_000, '2026-10-15')], 1).stammer, false, 'okänd cash räknades som noll');
});

test('sålt, utdelat och uttaget räknas med i kontrollen', () => {
  const floden = [
    rad('insattning', 10_000, '2026-10-15'),
    rad('kop', 10_000, '2026-10-16'),
    rad('salj', 6_000, '2026-11-01', { vinst: 1_000 }),
    rad('utdelning', 200, '2026-11-02'),
    rad('avgift', 50, '2026-11-02'),
    rad('uttag', 2_000, '2026-11-03'),
  ];
  const a = rakna([innehav(5_000, 5_500)], 4_150, floden);
  assert.equal(a.glapp, 0);
  assert.equal(a.insatt, 8_000);
  assert.equal(a.vinst, 1_650);
});

test('insatt per månad visar även en månad utan insättning', () => {
  const m = insattPerManad([rad('insattning', 100, '2026-10-15'), rad('uttag', 40, '2026-12-01'), rad('overforing', 9, '2026-11-01')], IDAG);
  assert.deepEqual(m, [{ manad: '2026-10', belopp: 100 }, { manad: '2026-11', belopp: 0 }, { manad: '2026-12', belopp: -40 }]);
  assert.deepEqual(insattPerManad([], IDAG), []);
  assert.equal(insattPerManad([rad('insattning', 1, '2020-01-01')], IDAG).length, 12);
});

test('en glömd insättning kräver ett mönster och att dagen har passerat', () => {
  const okt = rad('insattning', 1, '2026-10-15');
  const nov = rad('insattning', 1, '2026-11-15');
  assert.equal(glomdInsattning([okt, nov], '2026-12-15'), null, 'dagen är inte passerad');
  assert.equal(glomdInsattning([okt, nov], '2026-12-16'), '2026-12');
  // Även efter månadsskiftet, tills nästa månad tar vid.
  assert.equal(glomdInsattning([okt, nov], '2027-01-05'), '2026-12');
  assert.equal(glomdInsattning([okt, nov, rad('insattning', 1, '2026-12-10')], '2026-12-20'), null);
  assert.equal(glomdInsattning([nov], '2026-12-20'), null, 'en enda månad är inget mönster');
  assert.equal(glomdInsattning([], '2026-12-20'), null);
});

test('en insättning som läggs in i efterhand syns bakåt i kurvan', () => {
  const dagar = [{ dag: '2026-12-01', innehav: 90, cash: 10 }, { dag: '2026-12-24', innehav: 190, cash: 0 }];
  assert.deepEqual(vardekurva(dagar, [rad('insattning', 80, '2026-10-15'), rad('insattning', 100, '2026-12-23')]), [
    { dag: '2026-12-01', varde: 100, insatt: 80 },
    { dag: '2026-12-24', varde: 190, insatt: 180 },
  ]);
});
