import assert from 'node:assert/strict';
import test from 'node:test';
import { avstand, FONDER, marknaden, REGEL, simulera, tolkaKurser, utfall } from '../lib/simulering/regel.ts';

// Påhittade kurser, alla vardagar utom nyårsdagen från oktober 1997 till 2018.
const dagar = [];
for (let t = Date.UTC(1997, 9, 1); t <= Date.UTC(2018, 11, 20); t += 86_400_000) {
  const d = new Date(t);
  if (d.getUTCDay() % 6 !== 0 && !d.toISOString().includes('-01-01')) dagar.push(d.toISOString().slice(0, 10));
}
const serie = (f) => dagar.map((d, i) => [d, f(i, d)]);
const vaxel = (f = () => 10) => dagar.filter((d) => d >= '1999-01-01').map((d, i) => [d, f(i)]);
const alla = (f) => FONDER.map(() => serie(f));
const nara = (a, b, tal = 1e-6) => assert.ok(Math.abs(a - b) < tal, `${a} är inte ${b}`);

test('en jämn uppgång: regeln äger allt och tappar bara avgiften mot index', () => {
  const s = simulera(marknaden(alla((i) => 100 * 1.0003 ** i), vaxel()));
  assert.equal(s.perioder.allt.regel.varstaFall > -0.51, true);
  nara(s.perioder.allt.regel.perAr, s.perioder.allt.index.perAr);
  nara(s.perioder.prov.regel.perAr, s.perioder.prov.utanRegel.perAr);
  assert.equal(s.bytenPerAr, 0);
  assert.ok(s.lage.fonder.every((f) => f.ager && f.avstand > 0));
  // Första dagen: hundra kronor minus en halv procent.
  nara(s.kurva[0].regel, 99.5);
});

test('ett långt fall: regeln går ur, index följer med ner', () => {
  const s = simulera(marknaden(alla((i, d) => (d < '2008-01-01' ? 100 + i * 0.05 : 235 - (i - 2670) * 0.05)), vaxel()));
  assert.ok(s.perioder.allt.regel.varstaFall > -20);
  assert.ok(s.perioder.allt.index.varstaFall < -40);
  // Alla fem säljs en gång på 20 år.
  nara(s.bytenPerAr, 5 / 19.96, 0.01);
  assert.ok(s.lage.fonder.every((f) => !f.ager));
});

test('regeln ser aldrig framtiden: ändrade kurser senare ändrar inget före', () => {
  const vagig = (i) => 100 + 30 * Math.sin(i / 90) + i * 0.02;
  const a = simulera(marknaden(alla(vagig), vaxel()));
  const b = simulera(marknaden(alla((i, d) => (d > '2010-06-30' ? vagig(i) * 1.1 : vagig(i))), vaxel()));
  const fore = (s) => s.kurva.filter((p) => p.datum <= '2010-06-30');
  assert.deepEqual(fore(a), fore(b));
  assert.notDeepEqual(a.kurva.at(-1), b.kurva.at(-1));
});

test('affären görs dagen efter beskedet, till den dagens kurs', () => {
  // Kursen stiger till sista dagen i juni 2005 och faller en tiondel dagen efter.
  const sista = dagar.indexOf('2005-06-30');
  const s = simulera(marknaden(alla((i) => (i <= sista ? 100 + i * 0.01 : (100 + sista * 0.01) * 0.9)), vaxel()));
  const vid = (m) => s.kurva.find((p) => p.datum.startsWith(m)).regel;
  // Fallet den 1 juli tas fullt ut, trots att beskedet i juni sade äg.
  nara(vid('2005-07') / vid('2005-06'), 0.9, 1e-4);
  // Beskedet i slutet av juli säger sälj, och avgiften dras i augusti.
  nara(vid('2005-08') / vid('2005-07'), 0.995, 1e-4);
});

test('i kronor: en starkare dollar ger avkastning, men styr inte regeln', () => {
  const s = simulera(marknaden(alla(() => 100), vaxel((i) => 10 + i * 0.001)));
  assert.ok(s.perioder.allt.index.perAr > 1);
  // Kursen ligger på sitt snitt, inte över det.
  assert.ok(s.lage.fonder.every((f) => !f.ager));
  assert.equal(s.perioder.allt.regel.perAr, 0);
});

test('värsta fallet och avkastningen per år', () => {
  const u = utfall([100, 150, 75, 121], ['2020-01-01', '2020-06-01', '2021-01-01', '2021-12-31']);
  nara(u.varstaFall, -50);
  nara(u.perAr, 10, 0.02);
});

test('snittet räknas på månadssluten, och den pågående månaden är inte med', () => {
  const m = marknaden(alla((i) => i + 1), vaxel());
  assert.equal(m.datum[m.slut.at(-1)], '2018-11-30');
  assert.throws(() => avstand(m.dollar[0], m.slut, 5, REGEL.manader), /För få/);
  nara(avstand([1, 2, 3, 6], [0, 1, 2, 3], 3, 3), 6 / (11 / 3) - 1);
});

test('källans fel stoppar testet i stället för att bli en vinst', () => {
  const csv = (...r) => ['date,close,adjClose', ...r].join('\n');
  assert.deepEqual(tolkaKurser(csv('1998-01-02,90,55.5', '1998-01-05,91,56'), '1998-02-01'), [['1998-01-02', 55.5], ['1998-01-05', 56]]);
  assert.throws(() => tolkaKurser('Error: too many requests', '1998-02-01'), /format/);
  assert.throws(() => tolkaKurser(csv('2005-01-03,1,1'), '1998-02-01'), /för sent/);
  assert.throws(() => tolkaKurser(csv('1998-01-02,1,1', '1998-01-05,1,2'), '1998-02-01'), /hopp/);
  assert.throws(() => tolkaKurser(csv('1998-01-02,1,1', '1998-02-05,1,1'), '1998-02-01'), /Lucka/);
  assert.throws(() => tolkaKurser(csv('1998-01-02,1,'), '1998-02-01'), /Oläslig/);
});
