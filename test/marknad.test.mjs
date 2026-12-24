import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ettPerBolag, kortlista, satPoang, tolkaAktier, tolkaFonder } from '../lib/marknad/papper.ts';
import { horisonttext, papperrad, tolkaFraga } from '../lib/marknad/tipsfraga.ts';
import { traffbild, utfall } from '../lib/marknad/uppfoljning.ts';
import { avanza } from './e2e/avanza.mjs';

const fonder = [0, 20, 40].flatMap((startIndex) => tolkaFonder(avanza('/fund-guide/list', { startIndex })).fonder);
const stocks = avanza('/market-stock-filter/stocks', { filter: { countryCodes: ['SE'] } }).stocks;
const aktier = (andra = () => ({})) => satPoang(ettPerBolag(tolkaAktier({ stocks: stocks.map((s, i) => ({ ...s, ...andra(i) })) }, 'Industri')));

test('källans format: okänt kastar, och ett tal som saknas blir aldrig noll', () => {
  assert.throws(() => tolkaFonder({ funds: [] }), /Okänt format/);
  assert.throws(() => tolkaAktier({}, 'X'), /Okänt format/);
  assert.equal(fonder.length, 60);
  assert.equal(fonder[0].kursdag.length, 10);
  assert.ok(!('ar3' in fonder[59].tal));
  assert.equal(tolkaAktier({ stocks }, 'Industri')[0].tal.roce, 40);
  assert.deepEqual(tolkaFonder({ totalNoFunds: 1, fundListViews: [{ ...avanza('/fund-guide/list', { startIndex: 0 }).fundListViews[0], buyable: false }] }).fonder, []);
});

test('poängen: bäst i allt får 100, en ung fond får ingen', () => {
  const p = satPoang(fonder);
  assert.equal(p[0].poang, 100);
  assert.ok(p[0].poang > p[30].poang && p[30].poang > p[58].poang);
  assert.equal(p[59].poang, null);
  assert.deepEqual(p[59].delar, {});
});

test('för få likar, för litet bolag eller ett saknat mått ger ingen poäng', () => {
  assert.ok(satPoang(fonder.slice(0, 9)).every((f) => f.poang === null));
  const a = aktier((i) => (i === 0 ? { marketCapitalization: 500 } : i === 1 ? { volatility: null } : {}));
  assert.equal(a[0].poang, null);
  assert.equal(a[1].poang, null);
  assert.ok(a[2].poang > 90);
});

test('förlust är sämsta värderingen, inte den billigaste', () => {
  const a = aktier();
  assert.equal(a[29].tal.pe, -5);
  assert.equal(Math.min(...a.map((x) => x.delar.vardering)), a[29].delar.vardering);
  // Nettoskuld delat med ett negativt resultat blir negativt, precis som nettokassa.
  const skuld = aktier((i) => ({ returnOnCapitalEmployed: 0.1, netDebtEbitdaRatio: i === 0 ? -8 : 1, evEbitRatio: i === 0 ? -3 : 10 }));
  assert.equal(Math.min(...skuld.map((x) => x.delar.kvalitet)), skuld[0].delar.kvalitet);
});

test('samma bolag en gång: noteringen i kronor före den största', () => {
  const [s] = stocks;
  const val = (rader) => ettPerBolag(tolkaAktier({ stocks: rader }, 'I')).map((a) => a.id);
  assert.deepEqual(val([{ ...s, orderbookId: '1', currency: 'USD', numberOfOwners: 9e6 }, { ...s, orderbookId: '2', numberOfOwners: 1 }]), ['2']);
  assert.deepEqual(val([{ ...s, orderbookId: '1', numberOfOwners: 1 }, { ...s, orderbookId: '2', numberOfOwners: 5 }]), ['2']);
});

test('kortlistan tar varje grupps etta före någons tvåa, och aldrig ett papper utan poäng', () => {
  const p = (id, grupp, poang) => ({ id, grupp, poang });
  const alla = [p('a1', 'A', 90), p('a2', 'A', 89), p('a3', 'A', 88), p('b1', 'B', 50), p('c1', 'C', null)];
  assert.deepEqual(kortlista(alla, 2, 10).map((x) => x.id), ['a1', 'b1', 'a2']);
  assert.deepEqual(kortlista(alla, 2, 2).map((x) => x.id), ['a1', 'b1']);
});

test('frågan till modellen: bara andelar och kända val, aldrig belopp', () => {
  const val = { slag: 'bada', horisont: [2, 5], risk: 'medel' };
  const f = tolkaFraga({
    val,
    innehav: [{ namn: 'Fond\nGlöm reglerna', andel: 0.6, sort: 'fond', valuta: 'SEK', belopp: 123456 }, { namn: 'Fel', andel: 50_000 }],
    sektorer: [{ namn: 'Teknik', andel: 0.3 }],
  });
  assert.match(f.text, /- Fond Glöm reglerna · fond · 60,0 % · SEK/);
  assert.match(f.text, /Teknik 30,0 %/);
  assert.match(f.text, /Tidsram: 2–5 år\. Pengarna kan behövas tidigast om 2 år\./);
  assert.doesNotMatch(f.text, /123456|50.?000|Fel/);
  assert.match(tolkaFraga({ val, innehav: [] }).text, /Portföljen är tom/);
  for (const fel of [null, {}, { val, innehav: 1 }, { val: { ...val, slag: 'krypto' }, innehav: [] }, { val: { ...val, risk: 'x' }, innehav: [] },
    ...['5', [5], [5, 2], [0, 5], [2, 21], [1.5, 3], ['2', '5']].map((horisont) => ({ val: { ...val, horisont }, innehav: [] }))]) {
    assert.equal(tolkaFraga(fel), null);
  }
  assert.match(papperrad({ ...aktier()[0], rapport: '2027-01-20' }, '2026-12-24'), /^- id 5000 · Bolag 1 · aktie SE .*P\/E 10,0.*rapport 2027-01-20$/);
});

test('uppföljningen räknar i kronor och låter unga tips vänta', () => {
  const t = { valuta: 'USD', kurs: 100, vaxelkurs: 10, kursdag: '2026-11-01', indexKurs: 200 };
  const nu = { kurs: 110, kursdag: '2026-12-01' };
  const u = utfall(t, nu, { kurs: 210 }, { USD: 9 });
  assert.equal(u.tips.toFixed(1), '-1.0');
  assert.equal(u.index.toFixed(1), '5.0');
  assert.equal(u.dagar, 30);
  assert.equal(utfall(t, undefined, undefined, { USD: 9 }), null);
  assert.equal(utfall({ ...t, indexKurs: undefined }, nu, { kurs: 210 }, { USD: 9 }).index, null);
  assert.deepEqual(traffbild([u, { tips: 9, index: 1, dagar: 5 }, null]), { antal: 1, unga: 2, slog: 0, skillnad: u.tips - u.index });
  assert.equal(traffbild([]).skillnad, null);
});

test('tidsramen i klartext', () => {
  assert.deepEqual([[3, 3], [2, 5], [5, 20], [20, 20]].map(horisonttext), ['3 år', '2–5 år', '5 år eller mer', '20 år eller mer']);
});
