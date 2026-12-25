import assert from 'node:assert/strict';
import test from 'node:test';
import { granska, namnerBolaget, kontotext } from '../lib/algoritm/beslut.ts';
import { antalFor, avrakna, kontanter, kostnad, laget, MINSTA_AFFAR, resultat } from '../lib/algoritm/konto.ts';

const dag = (n) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10);
const stapel = (n, o, c = o, h = Math.max(o, c), l = Math.min(o, c)) => ({ t: Date.UTC(2026, 0, 1 + n), o, h, l, c, v: 1 });
const ett = () => 1;
const post = (o = {}) => ({
  id: 'p1', papper: '1', typ: 'aktie', namn: 'Bolaget', valuta: 'USD', beslutad: dag(0), belopp: 400, stopp: 10,
  motiv: { tes: 'En tes.', skal: ['a', 'b'], fel: 'Om den faller.', dagar: 60, overtygelse: 'medel', kallor: [] },
  status: 'vantar', kopDag: null, kopKurs: null, kopVaxel: null, kopAvgift: null, antal: null,
  saljBeslutad: null, saljMotiv: null, saljDag: null, saljKurs: null, saljVaxel: null, saljAvgift: null, saljOrsak: null, ...o,
});
const kor = (p, l, idag, vaxel = ett, start = 2000) => avrakna(start, [p].flat(), new Map([['1', l], ['2', l]]), vaxel, idag);

test('köpet får öppningen dagen efter beslutet, i hela aktier och med avgift', () => {
  const l = [stapel(0, 50), stapel(1, 60, 61), stapel(2, 62)];
  const [p] = kor(post(), l, dag(2));
  assert.equal(p.kopDag, dag(1));
  assert.equal(p.kopKurs, 60);
  assert.equal(p.antal, 6);
  // 360 dollar: lägsta courtage 1 dollar, och 0,1 procent i spread.
  assert.ok(Math.abs(p.kopAvgift - 1.36) < 1e-9);
  assert.equal(p.status, 'oppen');
  // Samma dag som beslutet finns ingen kurs att få.
  assert.deepEqual(kor(post(), l, dag(0)), []);
});

test('växlingen kostar och räknas till kursen före dagen', () => {
  const v = (valuta, d) => (valuta === 'SEK' ? (d > dag(1) ? 9 : 0.1) : 1);
  const [p] = kor(post({ valuta: 'SEK' }), [stapel(1, 100)], dag(1), v);
  assert.equal(p.kopVaxel, 0.1);
  assert.equal(p.antal, 39);
  assert.ok(Math.abs(p.kopAvgift - 390 * (0.0025 + 0.001 + 0.0025)) < 1e-9);
});

test('stoppet följer toppen, prövas mot dagens lägsta och ger den sämre kursen vid ett hopp', () => {
  const upp = [stapel(1, 100), stapel(2, 110, 120), stapel(3, 119, 118, 120, 109), stapel(4, 118, 110, 118, 107)];
  const [p] = kor(post(), upp, dag(5));
  assert.equal(p.saljDag, dag(4));
  assert.equal(p.saljKurs, 108);
  assert.equal(p.saljOrsak, 'stopp');
  const [q] = kor(post(), [stapel(1, 100), stapel(2, 80, 85)], dag(3));
  assert.equal(q.saljKurs, 80);
  // Dagens stapel är inte klar och får inte lösa ut något.
  assert.equal(kor(post(), [stapel(1, 100), stapel(2, 80, 85)], dag(2))[0].status, 'oppen');
  // Dagens topp får inte höja stoppet samma dag.
  assert.equal(kor(post(), [stapel(1, 100), stapel(2, 100, 130, 130, 95)], dag(3))[0].status, 'oppen');
});

test('resultatet blir detsamma om det räknas varje dag eller allt på en gång', () => {
  const l = [stapel(1, 100, 99, 101, 95), stapel(2, 101, 112), stapel(3, 111, 104, 112, 103), stapel(4, 104, 99, 104, 98)];
  let stegvis = [post(), post({ id: 'p2', papper: '2', stopp: 6 })];
  const direkt = kor(stegvis, l, dag(6));
  for (let i = 0; i <= 6; i++) {
    const nya = new Map(kor(stegvis, l.filter((x) => x.t <= Date.UTC(2026, 0, 1 + i)), dag(i)).map((p) => [p.id, p]));
    stegvis = stegvis.map((p) => nya.get(p.id) ?? p);
  }
  assert.deepEqual(stegvis, direkt);
});

test('beslutad försäljning sker dagen efter, men stoppet går före', () => {
  const oppen = { ...kor(post(), [stapel(1, 100)], dag(1))[0], status: 'saljs', saljBeslutad: dag(2), saljMotiv: 'Klar.' };
  const [p] = kor(oppen, [stapel(1, 100), stapel(2, 101), stapel(3, 105)], dag(3));
  assert.deepEqual([p.saljDag, p.saljKurs, p.saljOrsak], [dag(3), 105, 'beslut']);
  assert.ok(resultat(p) < 5 && resultat(p) > 4);
  const [q] = kor(oppen, [stapel(1, 100), stapel(2, 95, 85), stapel(3, 105)], dag(3));
  assert.deepEqual([q.saljDag, q.saljOrsak], [dag(2), 'stopp']);
});

test('kontot blir aldrig negativt och ett köp utan pengar stryks', () => {
  const m = Array.from({ length: 4 }, (_, i) => post({ id: `p${i}`, papper: String(1 + (i % 2)), belopp: 900 }));
  const klara = avrakna(2000, m, new Map([['1', [stapel(1, 50)]], ['2', [stapel(1, 70)]]]), ett, dag(1));
  assert.ok(kontanter(2000, klara, dag(1)) >= 0);
  assert.deepEqual(klara.map((p) => p.status), ['oppen', 'oppen', 'oppen', 'struken']);
  assert.equal(antalFor('aktie', 'USD', 99, 100, 1), 0);
  const n = antalFor('krypto', 'USD', 300, 60_000, 1);
  assert.ok(Math.abs(n * 60_000 + kostnad('krypto', 'USD', n * 60_000, 1) - 300) < 1e-6);
});

test('en uppdelad aktie ändrar inte värdet', () => {
  const [p] = kor(post(), [stapel(1, 100)], dag(1));
  const delad = [stapel(1, 25), stapel(2, 26, 27)];
  const k = laget({ start: 2000, dag: dag(0) }, [p], new Map([['1', delad]]), [stapel(1, 10), stapel(2, 10)], ett, dag(2));
  assert.ok(Math.abs(k.innehav[0].varde - p.antal * 108) < 1e-6);
  assert.ok(Math.abs(k.innehav[0].stoppniva - 27 * 0.9 * (26 / 26)) < 3);
  assert.equal(kor(p, [...delad, stapel(3, 27)], dag(4)).length, 0);
});

test('läget: index betalar också avgift, och kurvan börjar på insatsen', () => {
  const index = [stapel(0, 9), stapel(1, 10, 10), stapel(2, 10, 11)];
  const k = laget({ start: 2000, dag: dag(0) }, [], new Map(), index, ett, dag(2));
  assert.deepEqual(k.kurva.map((x) => x.varde), [2000, 2000, 2000]);
  assert.equal(k.kurva[0].index, 2000);
  assert.ok(Math.abs(k.index - (2000 - 12) * 1.1) < 1e-6);
  assert.equal(k.kontanter, 2000);
});

const kandidater = [
  { id: '1', typ: 'aktie', namn: 'Bolaget', valuta: 'USD', pris: 60 },
  { id: '2', typ: 'aktie', namn: 'Dyrast', valuta: 'USD', pris: 700 },
  { id: '3', typ: 'etf', namn: 'Fonden', valuta: 'EUR', pris: 120 },
  { id: 'BTC', typ: 'krypto', namn: 'Bitcoin', valuta: 'USD', pris: null },
  { id: 'ETH', typ: 'krypto', namn: 'Ethereum', valuta: 'USD', pris: null },
];
const kop = (id, o = {}) => ({
  id, andel: 20, stopp: 15, tes: 'Marknaden underskattar hur länge efterfrågan håller i sig efter rapporten.', skal: ['Ett skäl.', 'Ett till.'],
  fel: 'Om orderboken krymper i maj.', dagar: 90, overtygelse: 'medel', kallor: [1], ...o,
});
const kallor = [{ titel: 'K', url: 'https://example.com', citat: 'Bolaget höjde prognosen. Dyrast sänkte sin.' }, { titel: 'Fed höjer räntan', url: 'https://example.com/fed', citat: 'Styrräntan höjdes.' }];
const tomt = laget({ start: 2000, dag: dag(0) }, [], new Map(), [], ett, dag(0));
const prova = (k, poster = [], lage = tomt) => granska({ facit: [], betyg: ['1', '2'].map((id) => ({ id, sannolikhet: 60, skal: 'nyhet' })), laget: '', salj: [], kop: k, avstod: [], lardom: null }, kandidater, poster, lage, kallor, dag(9));

test('koden stoppar köp utan underlag och över taken', () => {
  const stopp = (o) => prova([kop('1', o)]).stoppade[0]?.varfor;
  assert.equal(stopp({}), undefined);
  assert.match(stopp({ tes: 'Den går upp.' }), /Motiveringen/);
  assert.match(stopp({ skal: ['Ett.', ' '] }), /Motiveringen/);
  assert.match(stopp({ kallor: [7] }), /källa/);
  assert.match(stopp({ andel: 3 }), new RegExp(String(MINSTA_AFFAR)));
  assert.match(prova([kop('99')]).stoppade[0].varfor, /kandidaterna/);
  assert.match(prova([kop('2')]).stoppade[0].varfor, /enda aktie/);
  const [a] = prova([kop('1', { andel: 90, stopp: 2 })]).kop;
  assert.deepEqual([a.belopp, a.stopp], [400, 8]);
  assert.equal(prova([kop('3', { andel: 90 })]).kop[0].belopp, 1200);
  assert.deepEqual(prova([kop('BTC'), kop('ETH')]).kop.map((x) => x.belopp), [300, 200]);
  assert.match(prova([kop('1'), kop('1')]).stoppade[0].varfor, /Ägs redan/);
  const sald = post({ status: 'stangd', kopDag: dag(1), saljDag: dag(5) });
  assert.match(prova([kop('1')], [sald]).stoppade[0].varfor, /dagar sedan/);
});

test('en aktie kräver en källa om bolaget, och utan fungerande sökning köps bara fonder', () => {
  assert.match(prova([kop('1', { kallor: [2] })]).stoppade[0].varfor, /handlar om bolaget/);
  const [a] = prova([kop('1', { kallor: [2, 1] })]).kop;
  assert.deepEqual(a.motiv.kallor[0], { titel: 'Fed höjer räntan', url: 'https://example.com/fed' });
  assert.equal(prova([kop('3', { kallor: [2] })]).kop.length, 1);
  const utan = granska({ facit: [], betyg: [], laget: '', salj: [], kop: [kop('1'), kop('BTC'), kop('3')], avstod: [], lardom: null }, kandidater, [], tomt, kallor, dag(9), ['Nyheterna']);
  assert.deepEqual(utan.kop.map((k) => k.papper), ['3']);
  assert.match(utan.stoppade[0].varfor, /inget underlag: nyheterna/);
});

test('bolaget känns igen fast listan och artikeln skriver namnet olika', () => {
  const n = (namn, titel, url = 'https://example.com/1') => namnerBolaget(namn, { titel, url });
  for (const [namn, titel] of [
    ['CF Industries', 'CF Industries Holdings, Inc. Reports Q3'], ['PBF Energy A', 'PBF Energy beats'], ['TKH GROUP N.V.', 'TKH Q3 trading update'],
    ['Taiwan Semicond Mfg Co', 'Taiwan Semiconductor profit up'], ['H&M B', 'H&M ökar'], ['K & S AG', 'K+S hebt Prognose'],
    ['The Hershey', 'Hershey cuts'], ['Petroleo Brasileiro Petrobras SA ADR Class A share    ', 'Petróleo Brasileiro output'], ["L'Oreal", 'L’Oréal Q3'],
  ]) assert.ok(n(namn, titel), namn);
  assert.ok(n('CF Industries', 'Resultat', 'https://example.com/cf-industries-q3'));
  for (const [namn, titel] of [['CF Industries', 'FOMC December: Fed Hikes'], ['PBF Energy A', 'SM Energy beats'], ['HP', 'HPE results'], ['Orion B', 'Orionid meteor']]) {
    assert.ok(!n(namn, titel), `${namn}: ${titel}`);
  }
});

test('modellen får aldrig se hur en kryptovaluta gått', () => {
  const [p] = avrakna(2000, [post({ papper: 'BTC', typ: 'krypto', namn: 'Bitcoin', belopp: 300, stopp: 30 })], new Map([['BTC', [stapel(1, 60_000)]]]), ett, dag(1));
  const l = laget({ start: 2000, dag: dag(0) }, [p], new Map([['BTC', [stapel(1, 60_000), stapel(2, 60_000, 77_777)]]]), [stapel(1, 10)], ett, dag(2));
  const t = kontotext(l, 2000, [p], dag(2));
  assert.ok(l.innehav[0].utveckling > 25);
  assert.match(t, /Bitcoin · 15 % av kontot/);
  assert.match(t, /Kontanter: 85 %/);
  assert.doesNotMatch(t, /77|60.?000|29|28|Sedan starten/);
});
