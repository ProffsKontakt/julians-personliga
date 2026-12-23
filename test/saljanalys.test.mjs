import assert from 'node:assert/strict';
import { test } from 'node:test';
import { avgjordaI, batterimarken, jamfor, perGrupp, saldesMed, vunnaPerManad } from '../lib/saljanalys.ts';

const affar = (stangd, produkter, o = {}) => ({
  status: 'vunnen', varde: 100, rorligKostnad: 60, oppnad: '2026-01-01', stangd,
  innehall: produkter && {
    produkter, paneler: null, rader: [],
    batteri: produkter.includes('batteri') ? { marke: o.marke ?? 'A', modell: null, kwh: null } : null,
  },
  ...o,
});

test('andelen räknas på batteriaffärerna, och okänt innehåll står utanför', () => {
  const m = saldesMed([
    affar('2026-10-01', ['batteri']),
    affar('2026-10-01', ['sol', 'batteri']),
    affar('2026-10-01', ['sol', 'batteri', 'laddbox']),
    affar('2026-10-01', ['sol']),
    affar('2026-10-01', undefined),
    affar('2026-10-01', ['batteri', 'varmepump'], { status: 'forlorad' }),
  ], 'batteri');
  assert.deepEqual([m.bas, m.kanda, m.okanda, m.ensam], [3, 4, 1, 1]);
  assert.deepEqual(m.med, [
    { produkt: 'sol', antal: 2 }, { produkt: 'laddbox', antal: 1 }, { produkt: 'varmepump', antal: 0 },
  ]);
});

test('märkena sorteras efter antal, inte pengar', () => {
  const m = batterimarken([
    affar('2026-10-01', ['batteri'], { marke: 'Dyr', varde: 9999 }),
    affar('2026-10-01', ['batteri'], { marke: 'Vanlig' }),
    affar('2026-10-01', ['batteri'], { marke: 'Vanlig' }),
    affar('2026-10-01', ['sol']),
  ]);
  assert.deepEqual(m.map((g) => [g.namn, g.antalVunna]), [['Vanlig', 2], ['Dyr', 1]]);
});

test('perioden: tre månader över ett årsskifte, en månad, och allt', () => {
  const d = ['2025-10-31', '2025-11-01', '2026-01-31', '2026-02-01', undefined].map((s) => affar(s));
  const n = (p) => avgjordaI(d, p, '2026-01').length;
  assert.deepEqual([n('3m'), n('2026-02'), n('alla')], [2, 1, 4]);
});

test('en månad utan affärer är noll i diagrammet', () => {
  assert.deepEqual(vunnaPerManad([affar('2026-08-03'), affar('2026-10-01'), affar('2026-09-01', undefined, { status: 'forlorad' })], '2026-11'), [
    { manad: '2026-08', antal: 1 }, { manad: '2026-09', antal: 0 }, { manad: '2026-10', antal: 1 }, { manad: '2026-11', antal: 0 },
  ]);
  assert.deepEqual(vunnaPerManad([], '2026-11'), []);
});

test('säljaren jämförs med de andra, källa för källa', () => {
  const d = [
    affar('2026-10-01', ['sol', 'batteri'], { saljare: 'Ett', kalla: 'X' }),
    affar('2026-10-01', undefined, { saljare: 'Ett', kalla: 'X', status: 'forlorad' }),
    affar('2026-10-01', ['sol'], { saljare: 'Två', kalla: 'X' }),
    affar('2026-10-01', ['sol']),
  ];
  assert.deepEqual(perGrupp(d, (x) => x.saljare).map((g) => g.namn).sort(), ['Ett', 'Två']);
  const j = jamfor(d, 'Ett');
  assert.deepEqual([j.saljare.vinstfrekvens, j.ovriga.vinstfrekvens], [50, 100]);
  assert.deepEqual([j.saljare.fleraProdukter, j.ovriga.fleraProdukter], [100, 0]);
  assert.deepEqual(j.kallor.map((k) => [k.namn, k.saljare.vinstfrekvens, k.ovriga.vinstfrekvens]), [['X', 50, 100]]);
});
