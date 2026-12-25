import assert from 'node:assert/strict';
import test from 'node:test';
import { gang } from './gang.mjs';
import { teknikrader } from '../lib/teknik/lage.ts';
import { heikin, installt, VERKTYG, verktyget } from '../lib/teknik/verktyg.ts';

const kurser = (...c) => c.map((x, i) => ({ t: i, o: x, h: x, l: x, c: x, v: 1 }));
const nara = (a, b, d = 0.01) => assert.ok(Math.abs(a - b) <= d, `${a} är inte ${b}`);
const rakna = (id, l, p) => verktyget(id).rakna(l, installt(verktyget(id), p));

test('inget verktyg ser framtiden: en kortare historik ger samma värden', () => {
  const l = gang(420);
  for (const v of VERKTYG) {
    const hela = v.rakna(l, installt(v));
    for (const n of [150, 300]) {
      const kort = v.rakna(l.slice(0, n), installt(v));
      for (const { nyckel } of v.linjer) {
        assert.equal(kort[nyckel].length, n, v.id);
        assert.deepEqual(hela[nyckel].slice(0, n), kort[nyckel], `${v.id} ${nyckel}`);
        assert.ok(kort[nyckel].some((x) => x !== null), `${v.id} ${nyckel} är tom`);
      }
    }
  }
});

test('varje verktyg klarar en enda stapel och en platt kurs utan att ge något som inte är ett tal', () => {
  for (const v of VERKTYG) {
    for (const l of [kurser(5), kurser(...new Array(120).fill(10)), []]) {
      for (const [k, s] of Object.entries(v.rakna(l, installt(v)))) assert.ok(s.every((x) => x === null || Number.isFinite(x)), `${v.id} ${k}`);
    }
  }
});

test('RSI enligt Wilders eget exempel', () => {
  const l = kurser(44.3389, 44.0902, 44.1497, 43.6124, 44.3278, 44.8264, 45.0955, 45.4245, 45.8433, 46.0826, 45.8931, 46.0328, 45.614, 46.282, 46.282, 46.0028, 46.0328);
  const { v } = rakna('rsi', l);
  assert.equal(v[13], null);
  nara(v[14], 70.53);
  nara(v[15], 66.32);
  nara(v[16], 66.55);
});

test('snitt, band och kanaler räknade för hand', () => {
  const l = kurser(1, 2, 3, 4, 5);
  assert.deepEqual(rakna('sma', l, { n: 3 }).v, [null, null, 2, 3, 4]);
  assert.deepEqual(rakna('ema', l, { n: 3 }).v, [null, null, 2, 3, 4]);
  nara(rakna('wma', l, { n: 3 }).v[4], (3 * 1 + 4 * 2 + 5 * 3) / 6, 1e-9);
  const b = rakna('bollinger', l, { n: 3, k: 2 });
  nara(b.topp[4], 4 + 2 * Math.sqrt(2 / 3), 1e-9);
  assert.deepEqual(rakna('donchian', l, { n: 2 }).topp, [null, 2, 3, 4, 5]);
  assert.deepEqual(rakna('roc', l, { n: 2 }).v.slice(2), [200, 100, (5 / 3 - 1) * 100]);
});

test('MACD är noll på en rät linje och ADX hittar en ren trend', () => {
  const upp = Array.from({ length: 200 }, (_, i) => ({ t: i, o: 100 + i, h: 101.5 + i, l: 99.5 + i, c: 101 + i, v: 10 }));
  const m = rakna('macd', upp);
  nara(m.v.at(-1), 7, 1e-6);
  nara(m.stapel.at(-1), 0, 1e-6);
  const a = rakna('adx', upp);
  nara(a.v.at(-1), 100, 1e-6);
  assert.ok(a.upp.at(-1) > a.ner.at(-1));
  const s = rakna('supertrend', upp).v;
  assert.ok(s.every((x, i) => x === null || x < upp[i].c), 'linjen ligger under en stigande kurs');
  const p = rakna('psar', upp).v;
  assert.ok(p.every((x, i) => x === null || x < upp[i].l));
});

test('inställningar utanför spannet rättas, och tomma blir förvalet', () => {
  const v = verktyget('bollinger');
  assert.deepEqual(installt(v, { n: 1, k: 99 }), { n: 2, k: 5 });
  assert.deepEqual(installt(v, { n: NaN }), { n: 20, k: 2 });
  assert.deepEqual(installt(v, { n: 20.6, k: 2.5 }), { n: 21, k: 2.5 });
});

test('Heikin-Ashi håller öppning och stängning innanför spannet', () => {
  for (const x of heikin(gang(200))) assert.ok(x.h >= Math.max(x.o, x.c) && x.l <= Math.min(x.o, x.c));
});

test('läget i ord: samma tal som verktygen, och inget om historiken är för kort', () => {
  const l = gang(300);
  const rader = teknikrader(l).join('\n');
  const rsi = rakna('rsi', l).v.at(-1);
  assert.match(rader, new RegExp(`RSI 14: ${Math.round(rsi)}`));
  assert.match(rader, /Mot snittet av 200 dagar/);
  assert.doesNotMatch(teknikrader(l.slice(0, 100)).join(), /200 dagar/);
  assert.deepEqual(teknikrader(l.slice(0, 59)), []);
  // En fond har en kurs om dagen: ingen ATR eller ADX.
  assert.doesNotMatch(teknikrader(l.map((x) => ({ ...x, o: x.c, h: x.c, l: x.c, v: null }))).join(), /ATR|ADX/);
});
