import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tolkaAvslut, tolkaEcb, tolkaNav, tolkaNoteringar, tolkaRiksbank, valjNotering } from '../lib/kurstolk.ts';

const hit = (type, title, orderBookId, currency) => ({ type, title, orderBookId, price: { last: '1', currency } });
const azn = tolkaNoteringar({
  hits: [
    hit('STOCK', 'AstraZeneca (AZN)', '3442', 'USD'),
    hit('STOCK', 'AstraZeneca (AZN)', '5431', 'SEK'),
    hit('STOCK', 'AstraZeneca (AZNl)', '2166113', 'GBP'),
    hit('CERTIFICATE', 'BULL AZN', '9', 'SEK'),
  ],
});

test('en aktie på flera börser: valutan avgör, kronor när inget är valt', () => {
  const isin = 'GB0009895292';
  assert.equal(valjNotering(azn, { nyckel: 'a', isin, valuta: 'USD' }).vald.id, '3442');
  assert.equal(valjNotering(azn, { nyckel: 'a', isin }).vald.id, '5431');
  assert.deepEqual(valjNotering(azn, { nyckel: 'a', isin, valuta: 'EUR' }), {
    vald: null, valutor: ['USD', 'SEK', 'GBP'],
  });
  assert.deepEqual(valjNotering([], { nyckel: 'a', isin }), { vald: null, valutor: [] });
});

test('på ticker duger bara exakt samma ticker', () => {
  const n = tolkaNoteringar({
    hits: [hit('STOCK', 'Hasko Invest B (HASKO B)', '2', 'SEK'), hit('STOCK', 'Investor B (INVE B)', '1', 'SEK'), hit('STOCK', 'ABB', '3', 'SEK')],
  });
  for (const ticker of ['INVE-B.ST', 'inve b', 'INVE B']) {
    assert.equal(valjNotering(n, { nyckel: 'x', ticker, valuta: 'SEK' }).vald.id, '1');
  }
  assert.equal(valjNotering(n, { nyckel: 'x', ticker: 'ABB' }).vald.id, '3');
  assert.equal(valjNotering(n, { nyckel: 'x', ticker: 'INVE A' }).vald, null);
});

test('okända format kastar i stället för att ge en siffra', () => {
  assert.throws(() => tolkaNoteringar({ fel: 1 }));
  assert.throws(() => tolkaAvslut({ last: 0, timeOfLast: 1 }));
  assert.throws(() => tolkaNav({ nav: 10 }));
  assert.throws(() => tolkaRiksbank([{ seriesId: 'SEKUSDPMI', date: '2026-12-22', value: 10.5 }]));
});

test('kursdagen räknas i svensk tid', () => {
  // 23.30 UTC den 22:a är den 23:e i Sverige.
  assert.deepEqual(tolkaAvslut({ last: 354, timeOfLast: Date.UTC(2026, 11, 22, 23, 30) }), {
    kurs: 354, datum: '2026-12-23',
  });
  assert.deepEqual(tolkaNav({ nav: 816.77, navDate: '2026-12-22T00:00:00' }), { kurs: 816.77, datum: '2026-12-22' });
});

test('valutakurserna bär den äldsta dagen', () => {
  const v = tolkaRiksbank(
    ['USD', 'EUR', 'NOK', 'DKK'].map((c, i) => ({ seriesId: `SEK${c}PMI`, date: `2026-12-2${2 - (i === 2)}`, value: i + 1 })),
  );
  assert.deepEqual(v, { datum: '2026-12-21', kurser: { SEK: 1, USD: 1, EUR: 2, NOK: 3, DKK: 4 } });
});

test('ECB i reserv: från euro till kronor, äldst först, och en halv dag räknas inte', () => {
  const dag = (d, q, extra = '') =>
    `<Cube time=${q}${d}${q}><Cube currency=${q}USD${q} rate=${q}1.0678${q}/><Cube currency=${q}SEK${q} rate=${q}11.2235${q}/>` +
    `<Cube currency=${q}DKK${q} rate=${q}7.4756${q}/>${extra}</Cube>`;
  const nok = (q) => `<Cube currency=${q}NOK${q} rate=${q}10.625${q}/>`;
  const d = tolkaEcb(`<Cube>${dag('2026-12-23', '"', nok('"'))}${dag('2026-12-22', "'", nok("'"))}${dag('2026-12-21', '"')}</Cube>`);
  assert.deepEqual(d.map((x) => x.datum), ['2026-12-22', '2026-12-23']);
  // Samma tal som Riksbanken hade den dagen.
  const k = d[1].kurser;
  assert.deepEqual([k.SEK, k.USD, k.EUR, k.NOK, k.DKK].map((v) => v.toFixed(5)), ['1.00000', '10.51086', '11.22350', '1.05633', '1.50135']);
  assert.equal(d[1].kalla, 'ECB');
  assert.throws(() => tolkaEcb('<html>Fel</html>'));
});
