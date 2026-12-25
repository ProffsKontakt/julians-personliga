import assert from 'node:assert/strict';
import test from 'node:test';
import { FONSTER, prova, soka } from '../lib/teknik/provning.ts';
import { billigast, courtaget, klassavgift } from '../lib/teknik/courtage.ts';
import { lagg, samla, stigande, svensk, tolkaFondljus, tolkaLjus, tolkaVision } from '../lib/teknik/ljus.ts';
import { gang } from './gang.mjs';

const nara = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} är inte ${b}`);
const stapel = (o, c, l = Math.min(o, c)) => ({ t: 0, o, h: Math.max(o, c), l, c, v: 1 });
const over = (tal) => ({ a: { vad: 'kurs' }, hur: 'over', b: { vad: 'tal', tal } });
const under = (tal) => ({ a: { vad: 'kurs' }, hur: 'under', b: { vad: 'tal', tal } });

test('affären görs till nästa öppning, med avgift åt båda hållen', () => {
  const l = [stapel(10, 9), stapel(10, 12), stapel(20, 21), stapel(22, 8), stapel(30, 30)];
  const u = prova(l, { kop: [over(11)], salj: [under(9)], stopp: null }, 0.01);
  assert.equal(u.lista.length, 1);
  assert.deepEqual([u.lista[0].in, u.lista[0].ut, u.lista[0].inKurs, u.lista[0].utKurs], [2, 4, 20, 30]);
  nara(u.lista[0].vinst, (30 * 0.99 ** 2 / 20 - 1) * 100);
  nara(u.regel, u.lista[0].vinst);
  nara(u.behall, (30 / 10) * 99 - 100);
  assert.equal(u.inne, 2 / 5);
});

test('stoppen ger öppningskursen när kursen öppnar under den', () => {
  const l = [stapel(10, 12), stapel(10, 10), stapel(10, 9.5, 8.9), stapel(5, 5)];
  const regel = { kop: [over(11)], salj: [], stopp: 10 };
  const u = prova(l, regel, 0);
  assert.deepEqual([u.lista[0].utKurs, u.lista[0].varfor], [9, 'stopp']);
  const gap = prova([l[0], l[1], stapel(6, 6)], regel, 0);
  assert.equal(gap.lista[0].utKurs, 6);
});

test('en korsning räknas en gång, inte varje dag kursen ligger över', () => {
  const l = [9, 12, 13, 10, 10, 12].map((c) => stapel(c, c));
  const u = prova(l, { kop: [{ ...over(11), hur: 'upp' }], salj: [under(11)], stopp: null }, 0);
  assert.deepEqual(u.lista.map((a) => a.in), [2]);
  // Att börja ovanför är ingen korsning.
  assert.equal(prova(l.slice(1, 4), { kop: [{ ...over(11), hur: 'upp' }], salj: [], stopp: null }, 0).affarer, 0);
});

test('en affär ändras inte av det som händer efteråt', () => {
  const l = gang(400);
  const r = FONSTER.utbrott.regel(20, 10);
  const hela = prova(l, r, 0.002);
  const kort = prova(l.slice(0, 250), r, 0.002);
  assert.ok(kort.affarer > 2);
  assert.deepEqual(kort.kurva, hela.kurva.slice(0, 250));
});

test('sökningen väljer på första delen och mäter på den andra', () => {
  const l = gang(1000);
  const s = soka(l, 'trend', 0.002);
  assert.equal(s.delning, 650);
  assert.equal(s.rutor.length, 49, 'fönster som inte hinner fyllas i provet är inte med');
  assert.ok(s.rutor.every((r) => r.val.regel <= s.bast.val.regel || r.val.affarer === 0));
  const r = FONSTER.trend.regel(s.bast.k, s.bast.s);
  nara(prova(l, r, 0.002, 650).regel, s.bast.prov.regel);
  // Urvalet får inte påverkas av hur provet gick.
  const annat = [...l.slice(0, 650), ...l.slice(650).map((x) => ({ ...x, o: x.o * 3, h: x.h * 3, l: x.l * 3, c: x.c * 3 }))];
  assert.deepEqual([soka(annat, 'trend', 0.002).bast.k, soka(annat, 'trend', 0.002).bast.s], [s.bast.k, s.bast.s]);
  assert.equal(soka(l.slice(0, 40), 'trend', 0), null);
});

test('staplarna: svensk dag, stigande tid och okänt format', () => {
  // 23.00 UTC den 26 är midnatt den 27 i Stockholm.
  assert.equal(svensk(1640559600000, true), Date.UTC(2021, 11, 27));
  assert.equal(svensk(Date.UTC(2026, 5, 1, 7, 10), false), Date.UTC(2026, 5, 1, 9, 10));
  const ohlc = [2, 1, 1].map((d) => ({ timestamp: d * 86_400_000, open: 1, high: 2, low: 1, close: d, totalVolumeTraded: 5 }));
  assert.equal(tolkaLjus({ ohlc: [...ohlc, { timestamp: 9e8, open: null }] }, true).length, 2);
  assert.throws(() => tolkaLjus({}, true));
  assert.deepEqual(tolkaFondljus({ dataSerie: [{ x: 0, y: 100 }, { x: 864e5, y: 300 }] }).map((x) => x.c), [100, 200]);
  assert.equal(stigande([stapel(1, 1), stapel(1, 2)])[0].c, 2);
});

test('kursfilen från Binance: tid i milli- och mikrosekunder, och skräp avvisas', () => {
  const [a, b] = tolkaVision('1500000000000,1,3,0.5,2,10,1,20,5,1,1,0\n1793491200000000,1,3,0.5,2,10,1,20,5,1,1,0\n');
  assert.deepEqual([a.t, a.c, a.omsatt, b.t], [1500000000000, 2, 20, 1793491200000]);
  assert.throws(() => tolkaVision('<Error>nej</Error>'));
  assert.throws(() => tolkaVision('1,2,3'));
});

test('veckor och månader: öppning från första dagen, stängning från sista', () => {
  const dag = (d, o, c, v = 1) => ({ t: Date.UTC(2026, 10, d), o, h: Math.max(o, c) + 1, l: Math.min(o, c) - 1, c, v });
  const l = [dag(28, 5, 6), dag(29, 6, 9), dag(30, 9, 3), { ...dag(1, 3, 4), t: Date.UTC(2026, 11, 1) }];
  assert.deepEqual(samla(l, 'vecka').map((x) => [x.o, x.c, x.v]), [[5, 9, 2], [9, 4, 2]]);
  assert.deepEqual(samla(l, 'manad').map((x) => [x.o, x.h, x.l, x.c]), [[5, 10, 2, 3], [3, 5, 2, 4]]);
  assert.deepEqual(lagg(l, l.slice(1, 2)), [null, 9, 9, 9]);
});

test('swing: säljer efter uppgången, köper efter fallet, alltid till nästa öppning', () => {
  const l = [100, 95, 104, 105, 120, 111, 110, 130].map((c) => stapel(c, c));
  const u = prova(l, FONSTER.swing.regel(7, 10), 0);
  // Lägst 95: 105 är 10 procent upp och säljs dagen efter till 120. Högst därefter 120: 111 är 7 procent ner.
  assert.deepEqual(u.lista.map((a) => [a.in, a.ut, a.inKurs, a.utKurs]), [[0, 4, 100, 120], [6, null, 110, 130]]);
  nara(u.regel, (120 / 100) * (130 / 110) * 100 - 100);
  nara(u.behall, 30);
});

test('swing ser aldrig framtiden, och missar en uppgång som aldrig vänder', () => {
  const l = gang(400);
  const r = FONSTER.swing.regel(5, 7);
  const hela = prova(l, r, 0.002);
  assert.ok(hela.affarer > 3);
  assert.deepEqual(prova(l.slice(0, 250), r, 0.002).kurva, hela.kurva.slice(0, 250));
  const upp = Array.from({ length: 300 }, (_, i) => stapel(100 * 1.003 ** i, 100 * 1.003 ** i));
  const u = prova(upp, r, 0);
  assert.equal(u.affarer, 1);
  assert.ok(u.regel < 9 && u.behall > 100);
  assert.equal(soka(l, 'swing', 0.002).rutor.length, 36);
  assert.equal(soka(l.slice(0, 100), 'swing', 0.002), null);
});

test('courtageklasserna: gränserna stämmer med Avanzas, och minimibeloppet slår igenom', () => {
  for (const [belopp, klass] of [[15_000, 'mini'], [16_000, 'small'], [45_000, 'small'], [47_000, 'medium'], [143_000, 'medium'], [144_000, 'fast']]) {
    assert.equal(billigast(belopp), klass, String(belopp));
  }
  assert.deepEqual([courtaget('mini', 100), courtaget('mini', 16_000), courtaget('small', 16_000)], [1, 40, 39]);
  const l = [stapel(100, 100), stapel(100, 100)];
  const u = prova(l, FONSTER.swing.regel(5, 5), klassavgift('fast', 10_000, 0));
  nara(u.avgifter, 0.99);
  nara(u.regel, -0.99);
  nara(u.regel, u.behall);
});
