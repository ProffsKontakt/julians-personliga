import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { genomlysPortfolj, kortnamn, nyaKurser, papperslista, slaIhop, tackning } from '../lib/exponering.ts';
import { DELAR, delFor, lasArkiv } from '../lib/fonder/arkiv.ts';
import {
  fondstam,
  tolkaDanske,
  tolkaDanskeLista,
  tolkaFi,
  tolkaRobur,
  traff,
  zipfiler,
} from '../lib/fonder/tolka.ts';

const nara = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

const instrument = (o) => `<FinansielltInstrument>
  <Tillgångsslag_enligt_LVF_5_kap>${o.typ ?? 'ÖverlåtbartVärdepapper'}</Tillgångsslag_enligt_LVF_5_kap>
  <Instrumentnamn>${o.namn}</Instrumentnamn><ISIN-kod_instrument>${o.isin}</ISIN-kod_instrument>
  <Landkod_Emittent>${o.land}</Landkod_Emittent>${o.antal ? `<Antal>${o.antal}</Antal><Nominellt_belopp />` : '<Antal /><Nominellt_belopp>7000.0</Nominellt_belopp>'}
  <Andel_av_fondförmögenhet_instrument>${o.andel}</Andel_av_fondförmögenhet_instrument>
  <Bransch><Branschkod_instrument>${o.sektor}</Branschkod_instrument><Bransch_namn_instrument /></Bransch>
</FinansielltInstrument>`;
const FI = `<Kvartalsslut>2026-09-30</Kvartalsslut><Fond_ISIN-kod>SE0000000001</Fond_ISIN-kod>
<Fond_namn>Blandfonden &amp; Co</Fond_namn><Fondförmögenhet>1000</Fondförmögenhet><Likvida_medel>50</Likvida_medel>
${instrument({ namn: 'Apple', isin: 'US0378331005', land: 'US', antal: 5, andel: '40.00', sektor: 45 })}
${instrument({ namn: 'Lån 2031', isin: 'XS0147484074', land: 'SE', andel: '30.00', sektor: 40 })}
${instrument({ namn: 'Annan fond', isin: 'SE0000000002', land: 'SE', antal: 1, andel: '25.00', sektor: 0, typ: 'Fondandel' })}`;

test('Finansinspektionen: aktier, räntepapper, kassa och fondandelar hålls isär', () => {
  const f = tolkaFi(FI);
  assert.equal(f.namn, 'Blandfonden & Co');
  assert.equal(f.datum, '2026-09-30');
  assert.deepEqual(f.sektorer, { IT: 0.4, Räntepapper: 0.3, 'Kassa och övrigt': 0.05 });
  assert.deepEqual(f.lander, { USA: 0.4, Sverige: 0.3, 'Kassa och övrigt': 0.05 });
  assert.deepEqual(f.bolag.map((b) => b.namn), ['Apple']);
  assert.deepEqual(f.fonder.map((b) => b.namn), ['Annan fond']);
  assert.throws(() => tolkaFi('<html>underhåll</html>'));
});

function zip(filer) {
  const delar = [];
  const katalog = [];
  let pos = 0;
  for (const [namn, text, metod] of filer) {
    const data = metod ? deflateRawSync(Buffer.from(text)) : Buffer.from(text);
    const lokal = Buffer.alloc(30);
    lokal.writeUInt16LE(namn.length, 26);
    const post = Buffer.alloc(46);
    post.writeUInt16LE(metod, 10);
    post.writeUInt32LE(data.length, 20);
    post.writeUInt16LE(namn.length, 28);
    post.writeUInt32LE(pos, 42);
    katalog.push(post, Buffer.from(namn));
    delar.push(lokal, Buffer.from(namn), data);
    pos += 30 + namn.length + data.length;
  }
  const slut = Buffer.alloc(22);
  slut.writeUInt32LE(0x06054b50, 0);
  slut.writeUInt16LE(filer.length, 10);
  slut.writeUInt32LE(pos, 16);
  return Buffer.concat([...delar, ...katalog, slut]);
}

test('zip: packade och opackade filer läses, skräp avvisas', () => {
  const ut = [...zipfiler(zip([['a.xml', 'hej åäö', 8], ['b.xml', 'rakt', 0]]))];
  assert.deepEqual(ut.map((f) => [f.namn, f.las()]), [['a.xml', 'hej åäö'], ['b.xml', 'rakt']]);
  assert.throws(() => [...zipfiler(Buffer.from('<html>inte en zip, men lång nog</html>'))]);
});

test('arkivet: varje fond ligger i sin del, och en trasig fond fäller inte de andra', () => {
  const tom = '<Fond_ISIN-kod>SE0000000009</Fond_ISIN-kod><Fond_namn>Tom fond</Fond_namn>';
  const { register, delar } = lasArkiv(zip([['a.xml', FI, 8], ['tom.xml', tom, 8], ['las.txt', 'x', 0]]));
  assert.deepEqual(register.fonder.map((f) => f.isin), ['SE0000000001', 'SE0000000009']);
  assert.deepEqual(register.aktier.US0378331005, ['Apple', 'US', '45']);
  assert.equal(delar.length, DELAR);
  assert.deepEqual(delar[delFor('a.xml')]['a.xml'], tolkaFi(FI));
  assert.equal(delar[delFor('tom.xml')]['tom.xml'], undefined);
  assert.throws(() => lasArkiv(zip([['las.txt', 'x', 0]])));
});

test('sparat svar visas bara när det täcker alla innehav, och en tyst källa skriver inte över', () => {
  const f = { fonder: ['A', 'B'], aktier: ['C'] };
  const sparat = { fonder: { A: { namn: 'gammal' }, B: null, X: { namn: 'såld' } }, aktier: { C: null }, hamtat: 1 };
  assert.deepEqual(Object.keys(tackning(sparat, f).fonder), ['A', 'B']);
  assert.equal(tackning(sparat, { fonder: ['A', 'Ny'], aktier: [] }), null);
  assert.equal(tackning(null, f), null);
  assert.deepEqual(tackning(null, { fonder: [], aktier: [] }), { fonder: {}, aktier: {}, fel: [] });

  const nytt = { fonder: { A: null, B: { namn: 'ny' } }, aktier: { C: null }, fel: ['A'] };
  const { visa, spara } = slaIhop(sparat, nytt, f, 99);
  assert.deepEqual(visa.fonder, { A: { namn: 'gammal' }, B: { namn: 'ny' } });
  assert.deepEqual(visa.fel, []);
  assert.equal(spara.hamtat, 0);
  assert.deepEqual(slaIhop(null, nytt, f, 99).visa.fel, ['A']);
  assert.equal(slaIhop(null, { ...nytt, fel: [] }, f, 99).spara.hamtat, 99);
});

const set = (o) => Object.entries(o).map(([l, v]) => `<set label="${l}" value="${v}" displayvalue='${v}%' />`).join('');
const SIDA = `<h2>Fondinnehav
per 30.10.2026</h2><tr><td>NVIDIA Corp.</td><td><span class="hide">0004</span>4,47%</td><td>Aktier</td><td>USD</td><td>USA</td><td>US67066G1040</td></tr>
<tr><td>Danske Invest SICAV Sverige Class SI</td><td>14,71%</td><td>Fonder</td><td>SEK</td><td>Danmark</td><td>LU1349495116</td></tr>
<tr><td>Årlig avkastning, %</td><td>16,71</td><td>14,16</td><td>8,60</td><td>10,75</td><td>10,50</td></tr>`;

test('Danske: sektorerna gäller aktiedelen och räknas om till hela fonden', () => {
  const f = tolkaDanske('B', SIDA, set({ IT: 60, 'Real estate': 39, Övriga: 1 }), set({ USA: 70, Holland: 20, Övriga: 10 }), set({ Aktier: 50, Obligationer: 48, Övriga: 2 }));
  assert.equal(f.datum, '2026-10-30');
  nara(f.sektorer.IT, 0.3);
  nara(f.sektorer.Fastigheter, 0.195);
  nara(f.sektorer.Räntepapper, 0.48);
  nara(f.lander.Nederländerna, 0.2);
  assert.deepEqual(f.bolag.map((b) => b.isin), ['US67066G1040']);
  assert.deepEqual(f.fonder.map((b) => b.isin), ['LU1349495116']);
  // Okänd aktiedel: sektorn blir okänd, inte fel.
  assert.deepEqual(tolkaDanske('B', SIDA, set({ IT: 100 }), set({ USA: 100 }), '').sektorer, { IT: 0 });
  assert.throws(() => tolkaDanske('B', SIDA, '', set({ USA: 40 }), ''));
});

test('kurslistorna ger kurs, valuta och NAV-dag', () => {
  const [d] = tolkaDanskeLista(`<tr data-x="1" id="4475" class="table-data product-element js-label">
    <p class="property-header small">Danske Invest Allocation</p><span class="headline-text x">Horisont Aktie Class SA</span><span class="hide">LU1349504479</span>
    <td class="r">SEK</td><td><span class="hide">20261222000000</span>22.12.2026</td>
    <td class="r"><span class="hide"> 9000000001633720</span><span></span>1.633,72</td></tr>`);
  assert.deepEqual(d, { isin: 'LU1349504479', namn: 'Danske Invest Allocation Horisont Aktie Class SA', kurs: 1633.72, valuta: 'SEK', datum: '2026-12-22', danskeId: '4475' });
  const [r] = tolkaRobur(String.raw`\"name\":\"Swedbank Robur Global Trends A\",\"legalName\":\"x\",\"isin\":\"SE0000537680\",\"currency\":\"SEK\",\"baseCurrency\":\"SEK\",\"closePrice\":816.77,\"closePriceDate\":\"2026-12-22\"`);
  assert.deepEqual(r, { isin: 'SE0000537680', namn: 'Swedbank Robur Global Trends A', kurs: 816.77, valuta: 'SEK', datum: '2026-12-22' });
  assert.throws(() => tolkaDanskeLista(''));
  assert.throws(() => tolkaRobur(''));
});

test('bankens förkortade fondnamn hittar rätt fond', () => {
  const namn = [
    'Swedbank Robur Global Trends A',
    'Swedbank Robur Globalfond A',
    'Danske Invest Allocation Horisont Aktie Class SA',
    'Danske Invest Allocation Horisont Aktie Class SA d',
    'Danske Invest Allocation Horisont Balanserad Class SA',
    'Danske Invest SICAV Sverige Småbolag Class SA',
    'Danske Invest SICAV Sverige Class SA',
  ];
  const basta = (q) => namn.map((n) => [traff(q, n, true), n]).sort((a, b) => b[0] - a[0])[0][1];
  assert.equal(basta('Swedb Rob Glb T'), namn[0]);
  assert.equal(basta('DIA Horis Akt SA'), namn[2]);
  assert.equal(basta('DIA HorisBala SA'), namn[4]);
  assert.equal(basta('DI SE SmåbolagSA'), namn[5]);
  assert.equal(kortnamn(namn[2]), 'Danske Horisont Aktie SA');
  assert.equal(kortnamn(namn[0]), 'Robur Global Trends A');
  assert.equal(traff('Glb', 'Global Payments'), 0);
  assert.equal(traff('swedbank xyz', namn[0], true), 0);
  assert.equal(fondstam('Danske Invest SICAV Sverige Class SI'), fondstam('Danske Invest SICAV Sverige Class A-sek h'));
  assert.notEqual(fondstam('Danske Invest Index Global'), fondstam('Danske Invest SICAV Global Class A'));
});

const innehav = (o) => ({ id: o.name, quantity: 1, avgCost: 1, currency: 'SEK', account: 'ISK', tags: [], createdAt: '', ...o });

test('portföljen vägs genom fonderna och det okända syns', () => {
  const fond = { namn: 'F', kalla: 'fi', datum: '2026-09-30', sektorer: { IT: 0.6 }, lander: { USA: 0.6, Sverige: 0.4 }, bolag: [{ isin: 'US0378331005', namn: 'Apple', andel: 0.1 }], fonder: [] };
  const g = genomlysPortfolj(
    [
      { holding: innehav({ name: 'Fonden', kind: 'fond', isin: 'SE0000537680' }), marketValue: 1000 },
      { holding: innehav({ name: 'Apple', kind: 'aktie', isin: 'US0378331005' }), marketValue: 500 },
      { holding: innehav({ name: 'Okopplad', kind: 'fond' }), marketValue: 500 },
    ],
    { fonder: { SE0000537680: fond }, aktier: { US0378331005: { land: 'USA', sektor: 'IT' } }, fel: [] },
  );
  const som = (l) => Object.fromEntries(l.map((e) => [e.label, Math.round(e.value)]));
  assert.deepEqual(som(g.sektorer), { IT: 1100, Okänt: 900 });
  assert.deepEqual(som(g.lander), { USA: 1100, Sverige: 400, Okänt: 500 });
  assert.deepEqual(som(g.bolag), { Apple: 600 });
  assert.deepEqual(g.luckor.map((l) => l.namn), ['Okopplad']);
  for (const l of [g.sektorer, g.lander]) nara(l.reduce((a, e) => a + e.share, 0), 1);
});

test('en ny kurs skriver aldrig över en senare handskriven, eller en annan valuta', () => {
  const k = [{ nyckel: 'SE0000537680|SEK', kurs: 10, valuta: 'SEK', datum: '2026-12-22' }];
  const f = (o) => nyaKurser([innehav({ name: 'x', kind: 'fond', isin: 'SE0000537680', ...o })], k).length;
  assert.equal(f({}), 1);
  assert.equal(f({ lastPrice: 9, lastPriceAt: '2026-12-21T12:00:00Z' }), 1);
  assert.equal(f({ lastPrice: 9, lastPriceAt: '2026-12-22T08:00:00Z' }), 1);
  assert.equal(f({ lastPrice: 10, lastPriceAt: '2026-12-22T12:00:00Z' }), 0);
  assert.equal(f({ lastPrice: 9, lastPriceAt: '2026-12-23T08:00:00Z' }), 0);
  assert.equal(f({ currency: 'EUR' }), 0);
  assert.equal(f({ kind: 'krypto' }), 0);
});

test('kurser hämtas för det som går att slå upp, utan antal och belopp', () => {
  const i = (o) => innehav({ name: 'x', kind: 'aktie', ...o });
  assert.deepEqual(
    papperslista([
      i({ isin: 'SE0000115446' }), i({ isin: 'SE0000115446', account: 'KF' }), i({ ticker: 'INVE-B.ST' }),
      i({}), i({ kind: 'fond', ticker: 'ROBUR' }), i({ kind: 'krypto', ticker: 'BTC' }),
    ]),
    [
      { nyckel: 'INVE-B.ST|SEK', ticker: 'INVE-B.ST', valuta: 'SEK' },
      { nyckel: 'SE0000115446|SEK', isin: 'SE0000115446', valuta: 'SEK' },
    ],
  );
});
