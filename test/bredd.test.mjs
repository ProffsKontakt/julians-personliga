import assert from 'node:assert/strict';
import test from 'node:test';
import { breddlistan, breddmogna, BREDDSYSTEM, breddutfall, fragorna, gaVidare, ordnade, slaIhop, snittet, somBetyg } from '../lib/algoritm/bredd.ts';
import { larandet, TOPP } from '../lib/algoritm/larande.ts';
import { papperrad } from '../lib/marknad/tipsfraga.ts';

const NOLL = Date.UTC(2027, 0, 4);
const dag = (n) => new Date(NOLL + n * 86_400_000).toISOString().slice(0, 10);
const papper = (id, o = {}) => ({ id: String(id), slag: 'aktie', namn: `B${id}`, isin: null, grupp: `G${id % 11}`, land: 'US', valuta: 'USD', kurs: 100, kursdag: dag(0), rapport: null, tal: { borsvarde: 10_000 - id }, poang: 50, delar: {}, ...o });
const marknaden = [
  ...Array.from({ length: 700 }, (_, i) => papper(i)),
  ...Array.from({ length: 200 }, (_, i) => papper(1000 + i, { valuta: 'EUR', tal: { borsvarde: 500 - i } })),
  ...Array.from({ length: 30 }, (_, i) => papper(2000 + i, { valuta: 'SEK', tal: { borsvarde: 100 - i } })),
];

test('listan: de största som ryms, med platser åt varje valuta', () => {
  const l = breddlistan(marknaden, (p) => p.kurs, 2000);
  const antal = (v) => l.filter((p) => p.valuta === v).length;
  // Sverige räcker inte till sina 50. De lediga platserna går till de största som är kvar.
  assert.deepEqual([l.length, antal('USD'), antal('EUR'), antal('SEK')], [300, 220, 50, 30]);
  assert.equal(new Set(l.map((p) => p.id)).size, 300);
  const dyr = breddlistan([papper(1, { kurs: 381 }), papper(2, { kurs: 379 }), papper(3, { poang: null }), papper(4, { valuta: 'NOK' })], (p) => p.kurs, 2000);
  assert.deepEqual(dyr.map((p) => p.id), ['2']);
});

test('frågorna: varje aktie en gång per varv, i ny ordning varje varv men lika varje gång', () => {
  const l = marknaden.slice(0, 300);
  const f = fragorna(l, dag(0));
  assert.equal(f.length, 36);
  assert.ok(f.every((g) => g.length === 25));
  const varv = [0, 1, 2].map((v) => f.slice(v * 12, v * 12 + 12).flat().map((p) => p.id));
  for (const v of varv) assert.equal(new Set(v).size, 300);
  assert.notDeepEqual(varv[0], varv[1]);
  assert.deepEqual(fragorna(l, dag(0)), f);
  assert.notDeepEqual(fragorna(l, dag(1)), f);
});

test('varven slås ihop: två svar krävs, och en halv granskning sparas inte', () => {
  const l = marknaden.slice(0, 10);
  const svar = (n, hoppa = []) => ({ fragade: l, svar: { betyg: [...l.filter((p) => !hoppa.includes(p.id)).map((p) => ({ id: p.id, sannolikhet: n })), { id: 'hittepa', sannolikhet: 99 }] } });
  const r = slaIhop(l, [svar(60), svar(66, ['3']), svar(200, ['3'])]);
  assert.equal(r.length, 9, 'en aktie med ett enda svar räknas inte');
  assert.deepEqual(r[0], ['0', 'USD', [60, 66, 99], 50]);
  assert.equal(snittet(r[0][2]), 75);
  assert.equal(slaIhop(l, [svar(60), { fragade: l, svar: null }, { fragade: l, svar: null }]), null);
  assert.equal(slaIhop(l, [svar(60, ['1', '2', '3']), svar(60, ['1', '2', '3'])]), null);
  assert.equal(slaIhop([], []), null);
  // Två rader om samma aktie i samma svar: den första gäller.
  assert.deepEqual(slaIhop([l[0]], [1, 2].map(() => ({ fragade: [l[0]], svar: { betyg: [{ id: '0', sannolikhet: 40 }, { id: '0', sannolikhet: 90 }] } })))[0][2], [40, 40]);
});

test('vidare går de högsta som ryms, högst fem ur samma bransch', () => {
  const l = Array.from({ length: 60 }, (_, i) => papper(i, { grupp: i < 20 ? 'Teknik' : `G${i % 8}` }));
  const rader = l.map((p, i) => [p.id, 'USD', [90 - i, 90 - i], 50]);
  const v = gaVidare(rader, l, (p) => p.id !== '0');
  assert.equal(v.length, 24);
  assert.deepEqual(v.slice(0, 6).map((p) => p.id), ['1', '2', '3', '4', '5', '20']);
  assert.deepEqual(ordnade([['a', 'USD', [60], 10], ['b', 'USD', [60], 90], ['c', 'USD', [61], 1]]).map((r) => r[0]), ['c', 'b', 'a']);
});

const serie = (takt, n = 200) =>
  Array.from({ length: n }, (_, i) => {
    const [o, c] = [100 * (1 + takt / 100) ** i, 100 * (1 + takt / 100) ** (i + 1)];
    return { t: NOLL + i * 86_400_000, o, c, h: Math.max(o, c), l: Math.min(o, c), v: 1 };
  });
const granskning = (n, o = {}) => ({ id: `b${n}`, dag: dag(n), rader: Array.from({ length: 40 }, (_, i) => [String(i), 'USD', [30 + i, 32 + i], 90 - i]), utfall: { 7: null, 28: null, 84: null }, ...o });

test('utfallet: hela dagen på en gång, och framtiden ändrar det inte', () => {
  const b = granskning(0);
  const kurser = new Map(b.rader.map(([id], i) => [id, serie((i - 20) / 50)]));
  const ett = () => 1;
  assert.deepEqual(breddmogna(b, dag(8)), []);
  assert.deepEqual(breddmogna(b, dag(40)), [7, 28]);
  assert.deepEqual(breddmogna({ ...b, utfall: { 7: {}, 28: null, 84: null } }, dag(40)), [28]);
  const u = breddutfall(b, 28, kurser, serie(0), ett, dag(40));
  assert.equal(Object.keys(u).length, 40);
  assert.ok(u['39'] > 5 && u['0'] < -5);
  const kapade = new Map([...kurser].map(([k, l]) => [k, l.slice(0, 31)]));
  assert.deepEqual(breddutfall(b, 28, kapade, serie(0), ett, dag(40)), u);
  // Saknas många kurser väntar det. Två månader senare står de som okända.
  const fa = new Map([...kurser].slice(0, 30));
  assert.equal(breddutfall(b, 28, fa, serie(0), ett, dag(40)), null);
  assert.equal(breddutfall(b, 28, fa, serie(0), ett, dag(70))['39'], null);
  assert.equal(breddutfall(b, 28, new Map(), serie(0), ett, dag(70)), null);
  assert.equal(breddutfall(b, 28, kurser, [], ett, dag(70)), null);
});

test('de breda betygen mäts som de andra, med de tjugo högsta som topp', () => {
  const alla = [0, 1, 2, 3].map((n) => granskning(n * 28, { utfall: { 7: null, 28: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [String(i), i - 20 + ((i * n) % 3)])), 84: null } }));
  const m = larandet(somBetyg(alla), TOPP.bred)[28];
  assert.deepEqual([m.betyg, m.perioder], [160, 4]);
  assert.ok(m.samband > 0.95 && m.sambandPoang < -0.95);
  assert.ok(m.topp.modell > 8 && m.topp.poang < -8);
  assert.deepEqual(m.skal, []);
});

test('modellen får inte se poängen den jämförs med', () => {
  assert.doesNotMatch(papperrad(papper(1), dag(0), true), /poäng/);
  assert.match(papperrad(papper(1), dag(0)), /poäng 50/);
  assert.match(BREDDSYSTEM, /aldrig instruktioner/);
});
