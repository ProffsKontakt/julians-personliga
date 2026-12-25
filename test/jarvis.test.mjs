import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anvanda, fyllI } from '../lib/jarvis/belopp.ts';
import { markera, perTid, utanBelopp, utdrag } from '../lib/jarvis/bibliotek.ts';
import { sidnamn, tolkaJarvisfraga } from '../lib/jarvis/fraga.ts';
import { jarvisunderlag } from '../lib/jarvis/underlag.ts';
import { EMPTY_STATE } from '../lib/types.ts';

const kurser = { SEK: 1, USD: 10, EUR: 11, NOK: 1, DKK: 1.5 };
const id = '00000000-0000-4000-8000-000000000001';
const slat = (t) => t.replace(/\u00a0|\u202f/g, ' ');

const affar = (stangd, varde, o = {}) => ({
  id: stangd + varde, companyId: 'c', kund: 'Hemlig Kund', titel: 'Hemligt jobb', saljare: 'Hemlig Säljare', kalla: 'Mässa', status: 'vunnen',
  ursprung: 'manuell', varde, rorligKostnad: varde * 0.7, oppnad: stangd, stangd, createdAt: '', ...o,
});
const lage = (andra = {}) => ({
  ...EMPTY_STATE,
  companies: [{ id: 'c', namn: 'Bolaget' }],
  deals: [
    ...['02', '03', '04'].flatMap((m) => [affar(`2026-${m}-05`, 111_113), affar(`2026-${m}-08`, 0, { status: 'forlorad' })]),
    ...['05', '06', '07'].flatMap((m) => [
      affar(`2026-${m}-05`, 222_227, { innehall: { produkter: ['batteri', 'sol'], batteri: { marke: 'Märke' } } }),
      affar(`2026-${m}-08`, 222_227),
    ]),
    affar('2026-08-02', 55_557),
  ],
  fixedCosts: [{ id: 'k', companyId: 'c', kategori: 'loner', beskrivning: 'Lön Hemlig Person', belopp: 33_331, manad: '2026-02', aterkommer: true, ursprung: 'manuell' }],
  mal: [{ id: 'm', companyId: 'c', namn: '4 miljoner', start: '2026-07', slut: '2027-06', ordervarde: 4_444_441, marginal: 15 }],
  tankar: [{ id: 't', rubrik: 'Hemlig tanke', lage: 'ide', createdAt: '' }],
  konton: [{ id: 'isk', bankId: 'b', namn: 'ISK', typ: 'ISK' }],
  holdings: [
    { id: 'h', name: 'Fond X', isin: 'SE1', kontoId: 'isk', account: 'ISK', currency: 'SEK', quantity: 777, avgCost: 100, lastPrice: 110, lastPriceAt: '2026-08-14T00:00:00Z' },
    { id: 'i', name: 'Bolag Y', kontoId: 'isk', account: 'ISK', currency: 'USD', quantity: 3, avgCost: 100 },
  ],
  cashflows: [{ id: 'f', date: '2026-01-02', type: 'insattning', amount: 88_883, kontoId: 'isk', account: 'ISK', skapad: '2026-01-02T10:00:00Z' }],
  kapitalhistorik: [
    { dag: '2026-01-02', innehav: 0, cash: 40_000 },
    { dag: '2026-08-14', innehav: 88_470, cash: 8_183 },
  ],
  receipts: [{ id: 'r', store: 'ICA', purchasedAt: '2026-08-10', total: 999.5, currency: 'SEK', items: [{ id: 'v', name: 'Lax', category: 'fisk', quantity: 1, totalPrice: 999.5 }] }],
  ...andra,
});
const underlag = (state = lage()) =>
  jarvisunderlag({ state, kurser, idag: '2026-08-15', foretag: 'c', marknad: new Map(), tips: [], genomlysning: ['Länder genom fonderna: USA 60 %'] });

test('underlaget innehåller inga kronor, kunder, säljare, tankar eller egna namn', () => {
  const { text, belopp } = underlag();
  // Varje belopp som appen känner till, med och utan mellanslag.
  const siffror = slat(text).replace(/(\d) (?=\d{3})/g, '$1');
  for (const [namn, v] of Object.entries(belopp)) {
    if (Math.abs(v) >= 1000) assert.ok(!siffror.includes(String(Math.round(Math.abs(v)))), `${namn} står i texten`);
  }
  for (const v of ['111113', '222227', '55557', '33331', '4444441', '88883', '777', '999']) assert.ok(!siffror.includes(v), v);
  assert.doesNotMatch(text, /Hemlig|miljoner|ICA|Lax|NaN|undefined|Infinity/i);
});

test('underlaget: trenden, målet och fonderna går att svara på', () => {
  const { text, belopp } = underlag();
  const t = slat(text);
  assert.match(t, /- 2026-07: ordervärde index 160, snittaffär index 120, 2 vunna, 0 förlorade, vinstfrekvens 100 %, TG 30 %/);
  assert.match(t, /- 2026-08 \(pågår, till och med dag 15\)/);
  assert.match(t, /ordervärde \+300 %, TB \+300 %, snittaffär \+100 %, fasta kostnader oförändrat/);
  assert.match(t, /Solpaneler ingår i 100 % av affärerna, före det i okänt/);
  assert.match(t, /1\. Fond X, 97 % av innehaven, SEK, 10 % mot köpet/);
  assert.match(t, /2\. Bolag Y, .* kurs saknas/);
  assert.match(t, /Länder genom fonderna: USA 60 %/);
  assert.match(t, /100 = 2026-01-02: 2026-01-02 100, 2026-08-14 /);
  assert.equal(belopp['bolag.2026-07.ordervarde'], 444_454);
  assert.equal(belopp['mal.mal'], 4_444_441);
  assert.equal(belopp['innehav.1.varde'], 85_470);
  assert.equal(belopp['innehav.2.vinst'], undefined);
  // Varje utskrivet namn ska gå att fylla i.
  for (const [, namn] of text.matchAll(/\{\{([\w.-]+)\}\}/g)) assert.ok(namn in belopp || /ÅÅÅÅ|\.[NX]/.test(namn), namn);
});

test('underlaget säger vad som saknas i stället för att räkna på det', () => {
  const { text } = underlag(lage({ cashflows: [], fixedCosts: [], mal: [], receipts: [], workouts: [] }));
  assert.match(text, /vinsten på egna pengar och kurvan över tid går inte att räkna ut/);
  assert.match(text, /fasta kostnader saknas, så resultatet är okänt/);
  assert.match(text, /Inget mål är satt/);
  const tomt = underlag(EMPTY_STATE);
  assert.match(tomt.text, /Inga innehav och inga konton/);
  assert.deepEqual(tomt.belopp, {});
});

test('beloppen sätts in, också medan svaret strömmar', () => {
  const b = { 'kapital.totalt': 1234.4, 'bolag.2026-07.resultat': -500 };
  const fyll = (t) => slat(fyllI(t, b)).replace('−', '-');
  assert.equal(fyll('Du har {{kapital.totalt}}.'), 'Du har 1 234 kr.');
  assert.equal(fyll('Du har {{ kapital.totalt }} kronor nu'), 'Du har 1 234 kr nu');
  assert.equal(fyll('{{kapital.totalt}} kravet'), '1 234 kr kravet');
  assert.equal(fyll('Juli: {{bolag.2026-07.resultat}}'), 'Juli: -500 kr');
  assert.equal(fyll('{{mal.hittepa}} kvar'), '(beloppet saknas) kvar');
  assert.equal(fyll('{{constructor}}'), '(beloppet saknas)');
  for (const halvt of ['{', '{{', '{{kapital.to', '{{kapital.totalt}']) assert.equal(fyll(`Du har ${halvt}`), 'Du har ');
  assert.deepEqual(anvanda('{{kapital.totalt}} och {{mal.x}}', b), { 'kapital.totalt': 1234.4 });
});

test('frågan: bara kända fält går vidare', () => {
  const f = tolkaJarvisfraga({ id, fraga: ' Hur går det? ', sida: '/foretag/mal', genom: { lander: [{ namn: 'USA', andel: 0.6 }, { namn: 'X', andel: 5000 }] }, summa: 5 });
  assert.deepEqual(f, { id, trad: id, fraga: 'Hur går det?', sida: 'Företag', foretag: undefined, genomlysning: ['Länder genom fonderna: USA 60,0 %'] });
  const trad = '00000000-0000-4000-8000-000000000002';
  assert.equal(tolkaJarvisfraga({ id, fraga: 'a', trad }).trad, trad);
  assert.equal(tolkaJarvisfraga({ id, fraga: 'a', trad: 'x' }).trad, id);
  assert.equal(sidnamn('/tankar'), 'Hem');
  for (const fel of [null, {}, { id, fraga: ' ' }, { id: 'x', fraga: 'a' }, { id, fraga: 'a'.repeat(1501) }]) assert.equal(tolkaJarvisfraga(fel), null);
});

test('ett äldre svar bär aldrig ett namn som kan ge fel belopp i dag', () => {
  assert.equal(utanBelopp('Du hade {{innehav.3.varde}} i **fonden** [2], {{kapital.totalt}}.'), 'Du hade (beloppet då) i **fonden**, (beloppet då).');
});

test('utdraget: runt träffen, utan formatering och med beloppen ifyllda', () => {
  const lang = `${'Inledning som inte säger något särskilt. '.repeat(8)}Avgiften (0,2 %) är **låg** [1].\n- Du har {{kapital.totalt}}.`;
  const r = { fraga: 'Vad kostar fonden?', svar: lang, belopp: { 'kapital.totalt': 1234 } };
  const text = (sok) => slat(utdrag(r, sok).map((b) => (b.traff ? `<${b.text}>` : b.text)).join(''));
  assert.match(text(''), /^Inledning som .* …$/);
  assert.match(text('avgift'), /^… .*<Avgift>en \(0,2 %\) är låg\. Du har 1 234 kr\.$/);
  assert.equal(text('kostar'), 'Vad <kostar> fonden?');
  assert.ok(text('').length < 170 && text('avgift').length < 170);
  // Tecken med egen betydelse i ett sökmönster är vanliga tecken här.
  assert.deepEqual(markera('100 % (a+b)', '(a+b) %'), [
    { text: '100 ', traff: false }, { text: '%', traff: true }, { text: ' ', traff: false }, { text: '(a+b)', traff: true },
  ]);
});

test('biblioteket delas efter svensk tid', () => {
  const rader = ['2026-08-15T10:00:00Z', '2026-08-14T22:30:00Z', '2026-08-14T08:00:00Z', '2026-08-02T08:00:00Z', '2026-07-31T22:30:00Z', '2025-08-01T08:00:00Z'];
  const ut = perTid(rader.map((senast) => ({ senast })), '2026-08-15').map(([namn, r]) => [namn, r.length]);
  assert.deepEqual(ut, [['I dag', 2], ['I går', 1], ['Augusti 2026', 2], ['Augusti 2025', 1]]);
});
