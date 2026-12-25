import assert from 'node:assert/strict';
import test from 'node:test';
import { affarsfacit, attStamma, betygen, granska, SYSTEM } from '../lib/algoritm/beslut.ts';
import { TAK } from '../lib/algoritm/konto.ts';
import { aktietaket, borsdag, kraven, larandet, larandetext, matUtfall, mogna, motIndex, omdome, rangsamband } from '../lib/algoritm/larande.ts';
import { lott } from '../lib/algoritm/lott.ts';
import { REGLER, skuggkonto, skuggorna, skuggpapper } from '../lib/algoritm/skuggor.ts';

const NOLL = Date.UTC(2027, 0, 4);
const dag = (n) => new Date(NOLL + n * 86_400_000).toISOString().slice(0, 10);
const ett = () => 1;
/** Stiger med `takt` procent per dag från 100. */
const serie = (takt, n = 200, fran = 0) =>
  Array.from({ length: n }, (_, i) => {
    const [o, c] = [100 * (1 + takt / 100) ** i, 100 * (1 + takt / 100) ** (i + 1)];
    return { t: NOLL + (fran + i) * 86_400_000, o, c, h: Math.max(o, c), l: Math.min(o, c), v: 1 };
  });
const betyg = (o = {}) => ({
  id: Math.random().toString(), omgang: 'a', dag: dag(0), papper: '1', namn: 'Bolaget', valuta: 'USD', sannolikhet: 60, poang: 50, skal: 'trend',
  utfall: { 7: null, 28: null, 84: null }, ...o,
});
/** En omgång med tio aktier där utfallet är `f(sannolikhet)`. */
const omgang = (n, f, h = 28) =>
  Array.from({ length: 10 }, (_, i) =>
    betyg({ omgang: `o${n}`, dag: dag(n * h), papper: String(i), sannolikhet: 40 + i * 3, poang: 100 - i, utfall: { 7: null, 28: null, 84: null, [h]: f(40 + i * 3, i) } }));

test('utfallet räknas från öppningen dagen efter, mot index och i dollar', () => {
  const index = serie(0);
  const l = serie(1);
  assert.equal(matUtfall(l, index, ett, 'USD', dag(0), 7, dag(8)), null, 'dagen är inte slut');
  const u = matUtfall(l, index, ett, 'USD', dag(0), 7, dag(20));
  assert.ok(Math.abs(u - (1.01 ** 8 - 1) * 100) < 0.01);
  // Kursen före betyget och efter periodens slut får inte ändra något.
  const andrad = l.map((x, i) => (i === 0 || i > 8 ? { ...x, o: 1, c: 1 } : x));
  assert.equal(matUtfall(andrad, index, ett, 'USD', dag(0), 7, dag(20)), u);
  const krona = (v, d) => (v === 'SEK' ? (d > dag(4) ? 0.11 : 0.1) : 1);
  assert.ok(matUtfall(serie(0), index, krona, 'SEK', dag(0), 7, dag(20)) > 9.9);
});

test('en aktie som slutat handlas räknas med sin sista kurs, men först när det är säkert', () => {
  const l = serie(-5, 5);
  assert.equal(matUtfall(l, serie(0), ett, 'USD', dag(0), 7, dag(20)), null);
  assert.ok(matUtfall(l, serie(0), ett, 'USD', dag(0), 7, dag(45)) < -15);
  assert.equal(matUtfall([], serie(0), ett, 'USD', dag(0), 7, dag(45)), null);
  assert.deepEqual(mogna(betyg(), dag(8)), []);
  assert.deepEqual(mogna(betyg(), dag(40)), [7, 28]);
  assert.deepEqual(mogna(betyg({ utfall: { 7: 1, 28: null, 84: null } }), dag(40)), [28]);
  assert.deepEqual(mogna(betyg(), dag(400)), []);
});

test('rangsambandet', () => {
  assert.equal(rangsamband([1, 2, 3], [10, 20, 90]), 1);
  assert.equal(rangsamband([1, 2, 3], [3, 2, 1]), -1);
  assert.equal(rangsamband([1, 2, 3], [5, 5, 5]), null);
});

test('omgångar i samma period räknas som ett försök', () => {
  const samma = Array.from({ length: 20 }, (_, n) => omgang(0, (s) => s).map((b) => ({ ...b, omgang: `x${n}`, dag: dag(n) }))).flat();
  const l = larandet(samma)[28];
  assert.deepEqual([l.perioder, l.betyg, l.samband], [1, 200, 1]);
  assert.equal(l.styrka, null);
  assert.match(larandetext(larandet(samma), []), /för få perioder/);
});

test('taket sänks när betygen inte håller, och bara då', () => {
  const tak = (f, n = 4) => aktietaket(larandet(Array.from({ length: n }, (_, i) => omgang(i, (s, j) => f(s, j, i))).flat())).tak;
  assert.equal(tak((s) => -s, 2), TAK.aktie, 'för tidigt att döma');
  assert.equal(tak((s) => -s), TAK.aktie / 2);
  assert.equal(tak((s, j, i) => s + ((j * 7 + i) % 5)), TAK.aktie);
  assert.ok(Math.abs(tak((s, j, i) => (i % 2 ? -s : s) + (i === 1 && j > 4 ? 200 : 0)) - TAK.aktie * 0.75) < 1e-9);
  const l = larandet([0, 1, 2].flatMap((n) => omgang(n, (s) => s - 50)))[28];
  assert.ok(l.topp.modell > l.topp.alla && l.topp.alla > l.topp.poang);
  assert.equal(l.trodde.slog, 100);
  assert.equal(l.tvivlade.slog, 0);
});

test('skuggkontot köper efter betyget, håller sina dagar och betalar avgift', () => {
  const kurser = new Map([['1', serie(0.5)], ['2', serie(-0.5)], ['3', serie(0)]]);
  const rader = Array.from({ length: 12 }, (_, n) =>
    [['1', 70, 10], ['2', 30, 90], ['3', 40, 50]].map(([papper, sannolikhet, poang]) => betyg({ omgang: `o${n}`, dag: dag(n * 7), papper, sannolikhet, poang }))).flat();
  const u = { bred: rader, djup: rader };
  const [djup, lugn, snabb, poang, slump] = skuggorna(u, kurser, serie(0), ett, dag(90));
  assert.deepEqual({ ...djup, id: '' }, { ...lugn, id: '' });
  assert.ok(lugn.utveckling > 0 && poang.utveckling < lugn.utveckling);
  assert.equal(lugn.index, -0.6);
  assert.ok(snabb.avslutade >= 1);
  assert.equal(slump.id, 'bred-slump');
  // Samma svar varje gång, och framtida kurser ändrar inget.
  const kapade = new Map([...kurser].map(([k, l]) => [k, l.filter((x) => x.t <= NOLL + 90 * 86_400_000)]));
  assert.deepEqual(skuggorna(u, kapade, serie(0), ett, dag(90)), [djup, lugn, snabb, poang, slump]);
  // Varje konto handlar på sina egna betyg.
  assert.deepEqual(skuggorna({ bred: rader, djup: [] }, kurser, serie(0), ett, dag(90)).map((k) => k.id), ['bred-lugn', 'bred-snabb', 'bred-poang', 'bred-slump']);
  assert.equal(skuggorna(u, new Map([['1', serie(0)]]), serie(0), ett, dag(90)), null);
  assert.equal(skuggorna({ bred: [], djup: [] }, new Map(), [], ett, dag(1)), null);
  assert.deepEqual(skuggpapper(u).sort(), ['1', '2', '3']);
});

test('lotten är jämn och beror inte på id:ts sista siffra', () => {
  const v = Array.from({ length: 4000 }, (_, i) => lott(`2027-01-04:${5000 + i}`));
  assert.ok(Math.abs(v.reduce((a, b) => a + b, 0) / v.length - 0.5) < 0.03);
  assert.ok(Math.abs(rangsamband(v.map((_, i) => i), v)) < 0.05);
});

test('ett år med en omgång per börsdag räknas på några sekunder', () => {
  const papper = Array.from({ length: 300 }, (_, i) => String(i));
  const kurser = new Map(papper.map((p, i) => [p, serie((i % 7) / 20 - 0.1, 400)]));
  const rader = Array.from({ length: 250 }, (_, n) => papper.map((p, i) => betyg({ omgang: `o${n}`, dag: dag(n), papper: p, sannolikhet: 30 + ((i * 13 + n) % 50), poang: (i * 7) % 100 }))).flat();
  const t = performance.now();
  assert.ok(skuggkonto(REGLER[2], rader, kurser, serie(0, 400), ett, dag(260)).avslutade > 50);
  skuggorna({ bred: rader, djup: rader.filter((_, i) => i % 12 === 0) }, kurser, serie(0, 400), ett, dag(260));
  larandet(rader.map((b, i) => ({ ...b, utfall: { 7: i % 9, 28: i % 11, 84: i % 13 } })), 20);
  assert.ok(performance.now() - t < 15_000, `${performance.now() - t} ms`);
});

const beslut = (o) => ({ facit: [], betyg: [], laget: '', salj: [], kop: [], avstod: [], lardom: null, ...o });
test('betyg sparas en gång per aktie i listan, inom gränserna', () => {
  const aktier = ['1', '2', '3'].map((id) => ({ id, namn: `B${id}`, valuta: 'SEK', poang: 50, annat: 'x' }));
  const { rader, utan } = betygen(beslut({ betyg: [{ id: '1', sannolikhet: 140, skal: 'nyhet' }, { id: '1', sannolikhet: 10, skal: 'risk' }, { id: '2', sannolikhet: NaN, skal: 'risk' }, { id: '9', sannolikhet: 50, skal: 'risk' }] }), aktier);
  assert.deepEqual(rader, [{ papper: '1', namn: 'B1', valuta: 'SEK', poang: 50, sannolikhet: 99, skal: 'nyhet' }]);
  assert.deepEqual(utan, ['B2', 'B3']);
});

test('en aktie med lågt eget betyg köps inte, och taket styr beloppet', () => {
  const kop = { id: '1', andel: 20, stopp: 15, tes: 'Marknaden underskattar hur länge efterfrågan håller i sig.', skal: ['Ett.', 'Två.'], fel: 'Om orderboken krymper i maj.', dagar: 90, overtygelse: 'hog', kallor: [1] };
  const prova = (betyg, tak) =>
    granska(beslut({ kop: [kop], betyg }), [{ id: '1', typ: 'aktie', namn: 'Bolaget', valuta: 'USD', pris: 60 }], [], { varde: 2000, innehav: [] }, [{ titel: 'Bolaget växer', url: 'https://example.com' }], dag(0), [], tak);
  assert.match(prova([]).stoppade[0].varfor, /inget betyg/);
  assert.match(prova([{ id: '1', sannolikhet: 50 }]).stoppade[0].varfor, /bara betyget 50/);
  assert.equal(prova([{ id: '1', sannolikhet: 60 }]).kop[0].belopp, 400);
  assert.equal(prova([{ id: '1', sannolikhet: 60 }], 0.1).kop[0].belopp, 200);
});

const sald = (o = {}) => ({ id: 'p', papper: '1', typ: 'aktie', namn: 'Bolaget', valuta: 'USD', status: 'stangd', antal: 1, kopDag: dag(1), kopKurs: 100, kopVaxel: 1, kopAvgift: 0, saljDag: dag(5), saljKurs: 110, saljVaxel: 1, saljAvgift: 0, ...o });
test('avstämningen: rätt affärer, resultat mot index och skillnaden mellan tur och rätt', () => {
  assert.equal(motIndex(sald(), serie(0), ett), 10);
  assert.deepEqual(attStamma([sald(), sald({ id: 'q', typ: 'krypto' }), sald({ id: 'r', status: 'oppen' }), sald({ id: 's', saljDag: dag(9) })], [], dag(9)).map((p) => p.id), ['p']);
  assert.deepEqual(attStamma([sald()], [{ post: 'p' }], dag(9)), []);
  const f = affarsfacit(beslut({ facit: [{ nr: 1, utfall: 'slog_inte_in', varfor: 'Ordrarna föll.', lardom: 'Vänta på rapporten.' }, { nr: 7, utfall: 'oklart', varfor: 'x', lardom: 'y' }] }), [sald()], () => 10);
  assert.equal(f.length, 1);
  assert.match(omdome(f[0]), /Tur/);
  assert.match(omdome({ ...f[0], motIndex: -3 }), /Fel tes/);
  assert.match(omdome({ ...f[0], utfall: 'slog_in' }), /rätt skäl/);
  assert.match(omdome({ ...f[0], motIndex: null }), /Går inte/);
});

test('kraven: inget är uppfyllt av sig självt', () => {
  const tomt = kraven(larandet([]), null, { utveckling: 0, index: 0, indexFall: 0, avslutade: 0 });
  assert.equal(tomt.length, 5);
  assert.ok(tomt.every((k) => !k.klart));
  const sk = (id, utveckling) => ({ id, utveckling, index: 5, fall: 0, innehav: 0, avslutade: 120, vinster: 1 });
  const bra = larandet(Array.from({ length: 7 }, (_, n) => omgang(n, (s, j) => s + ((j * 7 + n) % 5))).flat());
  const allt = kraven(bra, [sk('modell-lugn', 20), sk('bred-snabb', 1), sk('bred-poang', 8), sk('bred-slump', 4)], { utveckling: 12, index: 10, indexFall: -14, avslutade: 30 });
  assert.ok(allt.every((k) => k.klart), JSON.stringify(allt));
  assert.ok(!kraven(bra, [sk('modell-lugn', 7), sk('bred-poang', 8), sk('bred-slump', 4)], { utveckling: 12, index: 10, indexFall: -14, avslutade: 30 })[3].klart);
});

test('börsdagar: helger, nyårsdagen, juldagen och långfredagen är stängda', () => {
  for (const d of ['2026-12-25', '2026-12-26', '2026-12-27', '2027-01-01', '2027-03-26', '2028-04-14', '2024-03-29']) assert.ok(!borsdag(d), d);
  for (const d of ['2026-12-28', '2026-12-24', '2027-03-29', '2028-04-17', '2027-06-25']) assert.ok(borsdag(d), d);
});

test('instruktionen säger att varje aktie ska få betyg', () => assert.match(SYSTEM, /betyg på varje aktie/));
