import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gruppen } from '../lib/analys/grupp.ts';
import { dela, delaBedomning, Svarssamlare } from '../lib/analys/svar.ts';
import { jamfor, tolkaAktie, tolkaEtf, tolkaFond, tolkaInsyn, tolkaKurva } from '../lib/analys/tolka.ts';
import { pappersunderlag, tolkaPapperfraga } from '../lib/analys/underlag.ts';
import { agande } from '../lib/exponering.ts';
import { avanza } from './e2e/avanza.mjs';

const idag = new Date().toISOString().slice(0, 10);
const fran = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);
const aktie = (andra = {}) =>
  tolkaAktie(
    {
      grund: avanza('/stock-guide/5000'),
      kurs: avanza('/stock-guide/5000/quote'),
      detaljer: avanza('/stock-guide/5000/details'),
      insyn: avanza('/market-insider-transactions/transactions/5000'),
      nyheter: avanza('/stock-guide/news/5000'),
      ...andra,
    },
    { idag, fran },
  );

test('aktien: allt på plats, och fotnoterna är borta', () => {
  const a = aktie();
  assert.equal(a.namn, 'Bolag 1');
  assert.equal(a.tal.roe, 20);
  assert.equal(a.rapporter[0].text, 'Omsättningen ökade i Q3.');
  assert.deepEqual(a.handelser.map((h) => h.vad), ['Kvartalsrapport']);
  assert.deepEqual(a.nyheter.map((n) => n.rubrik), ['Bolag 1 vinner stor order']);
  assert.deepEqual(a.saknas, []);
});

test('aktien: en källa som inte svarar nämns, och inget blir noll', () => {
  const a = aktie({ detaljer: null, insyn: null, nyheter: null });
  assert.deepEqual(a.tal, {});
  assert.equal(a.insyn, null);
  assert.equal(a.saknas.length, 3);
  assert.throws(() => aktie({ grund: {} }), /Okänt format/);
  assert.throws(() => aktie({ kurs: { last: 0 } }), /ingen kurs/);
});

test('insyn: bara egna köp och försäljningar på börsen det senaste året', () => {
  const i = aktie().insyn;
  assert.deepEqual([i.kop, i.salj, i.affarer.length], [2e6, 5e5, 2]);
  // Olika valutor läggs aldrig ihop.
  const rad = (currency) => ({ transactionDate: idag, transactionType: 'Köp', totalValue: 10, currency, marketTransaction: true });
  assert.equal(tolkaInsyn({ transactions: [rad('SEK'), rad('USD')] }, fran).kop, 10);
  assert.equal(tolkaInsyn({}, fran), null);
});

test('fonder: hävstång sägs ut, och innehaven pekar på bolaget', () => {
  const e = tolkaEtf({ grund: avanza('/market-etf/7000'), detaljer: avanza('/market-etf/7000/details') });
  assert.match(e.fakta.find(([k]) => k === 'Hävstång')[1], /^2 gånger/);
  assert.deepEqual(e.innehav, [{ namn: 'Bolag 1', andel: 12, id: '5000' }]);
  assert.equal(e.sektorer[0].namn, 'Industri');
  assert.equal(e.tal.ar1, 33.55);
  const f = tolkaFond(avanza('/fund-guide/guide/1000'), '1000');
  assert.equal(f.innehav[0].id, '5000');
  assert.equal(f.plats, 'Fondbolaget');
  assert.throws(() => tolkaFond({}, '1'), /Okänt format/);
});

test('kurvan: jämförelsen börjar samma dag, annars finns den inte', () => {
  const D = 86_400_000;
  const k = tolkaKurva({ ohlc: [{ timestamp: 0, close: 50 }, { timestamp: D, close: 0 }, { timestamp: 20 * D, close: 60 }] });
  assert.deepEqual(k.map((p) => Math.round(p.v)), [0, 20]);
  assert.deepEqual(jamfor(k, [{ t: 0, v: 0 }, { t: 20 * D, v: 5 }]), [0, 5]);
  assert.equal(jamfor(k, [{ t: 15 * D, v: 0 }, { t: 20 * D, v: 5 }]), null);
  // Ett index med längre historia räknas om till samma början: 100 till 110 är 10 procent.
  const om = jamfor(k, [{ t: -100 * D, v: 0 }, { t: -1 * D, v: 100 }, { t: 19 * D, v: 120 }]);
  assert.deepEqual(om.map((v) => Math.round(v)), [0, 10]);
  assert.throws(() => tolkaKurva({}), /Okänt format/);
});

test('gruppen: förluster drar inte ner medianen, och en liten grupp får ingen', () => {
  const rad = (id, pe) => ({ id: String(id), namn: `B${id}`, poang: id, delar: {}, tal: { pe } });
  const rader = [...Array.from({ length: 9 }, (_, i) => rad(i, 10 + i)), rad(9, -100)];
  const g = gruppen('aktie', 'Industri', '9', rader);
  assert.equal(g.median.pe, 14);
  assert.equal(g.toppen[0].id, '8');
  assert.equal(gruppen('aktie', 'Industri', '0', rader.slice(0, 4)).median.pe, undefined);
  assert.equal(gruppen('aktie', 'Industri', 'finns inte', rader), null);
});

test('strömmen: texten före sökningen försvinner och källorna får nummer', () => {
  const s = new Svarssamlare();
  const text = (t) => ({ type: 'content_block_delta', delta: { type: 'text_delta', text: t } });
  const kalla = (url) => ({ type: 'content_block_delta', delta: { type: 'citations_delta', citation: { url, title: 'T' } } });
  const start = (type) => ({ type: 'content_block_start', content_block: { type } });
  const stopp = { type: 'content_block_stop' };
  const lang = 'Vinsten har stigit varje år sedan 2020 och skulden är låg jämfört med andra i branschen';
  const ut = [start('text'), text('Jag söker.'), stopp, start('server_tool_use'), stopp, start('web_search_tool_result'), stopp,
    start('text'), text(lang), kalla('https://a.se'), kalla('https://a.se'), kalla('javascript:x'), stopp, start('text'), text('.'), stopp].flatMap((h) => s.ta(h));
  assert.equal(s.text, `${lang} [1].`);
  assert.deepEqual(s.kallor, [{ titel: 'T', url: 'https://a.se' }]);
  assert.equal(ut.filter((r) => r.t === 'sok').length, 1);
  // En onödig sökning efter svaret får inte radera det.
  for (const h of [start('server_tool_use'), stopp, start('text'), text('Klart.'), stopp]) s.ta(h);
  assert.equal(s.text, `${lang} [1].\n\nKlart.`);
});

test('bedömningen och formen: bara det som är tillåtet, aldrig HTML', () => {
  assert.deepEqual(delaBedomning('BEDÖMNING: Avstå\n\nFör dyr.'), { bedomning: 'avsta', text: 'För dyr.' });
  assert.deepEqual(delaBedomning('**BEDÖMNING: Köp**\nBilligt.'), { bedomning: 'kop', text: 'Billigt.' });
  assert.equal(delaBedomning('BEDÖMNING: Kanske\nNja.').bedomning, null);
  assert.equal(delaBedomning('Köp aldrig på rykten.').bedomning, null);
  const d = dela('Ett [1]\nsamma\n\n## Rubrik\n- a\n- **b** [2]\n\n<b>x</b>');
  assert.deepEqual(d.map((s) => s.typ), ['stycke', 'rubrik', 'lista', 'stycke']);
  assert.deepEqual(d[2].rader[1], [{ typ: 'fet', text: 'b' }, { typ: 'kalla', nummer: 2 }]);
  assert.deepEqual(d[3].bitar, [{ typ: 'text', text: '<b>x</b>' }]);
});

test('frågan: bara kända fält och andelar går vidare', () => {
  const hel = {
    id: '00000000-0000-4000-8000-000000000000', typ: 'aktie', papper: '5000', fraga: ' Bra? ', horisont: [2, 20],
    innehav: [{ namn: 'Fonden', andel: 0.5, sort: 'fond', valuta: 'SEK', belopp: 123456 }, { namn: 'Kronor', andel: 50_000 }],
    agd: { direkt: 0.1, fonder: 0.02 }, konto: 'hemligt',
  };
  const f = tolkaPapperfraga(hel);
  assert.equal(f.fraga, 'Bra?');
  assert.match(f.person, /10 % av portföljen direkt och minst 2 % genom fonder/);
  assert.doesNotMatch(f.person, /123456|50000|Kronor|hemligt/);
  for (const fel of [{ typ: 'krypto' }, { papper: '../x' }, { fraga: ' ' }, { fraga: 'x'.repeat(1501) }, { id: 'x' }, { horisont: [5, 1] }, { innehav: null }]) {
    assert.equal(tolkaPapperfraga({ ...hel, ...fel }), null, JSON.stringify(fel));
  }
});

test('underlaget: tal med gruppens median, och namnen på insynspersoner stannar här', () => {
  const g = { slag: 'aktie', namn: 'Industri', antal: 30, median: { pe: 18 }, poang: 80, delar: {}, tal: {}, toppen: [] };
  const t = pappersunderlag(aktie(), g, idag);
  assert.match(t, /P\/E: 10 \(gruppens median 18\)/);
  assert.match(t, /Vd köpte för 2/);
  assert.doesNotMatch(t, /Person Ett/);
});

test('ägandet: direkt och genom fonder, på ISIN', () => {
  const h = (isin, name) => ({ holding: { isin, name }, marketValue: 1000 });
  const svar = { fonder: { F: { bolag: [{ isin: 'A', namn: 'x', andel: 0.05 }] } }, aktier: {}, fel: [] };
  assert.deepEqual(agande([h('A', 'x'), h('F', 'Fonden')], svar, { isin: 'A', namn: 'Bolaget' }), { direkt: 1000, fonder: 50 });
  assert.deepEqual(agande([h(undefined, 'bolaget')], null, { isin: 'A', namn: 'Bolaget' }), { direkt: 1000, fonder: 0 });
});
