import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tolkaAvslut, tolkaNav, tolkaNoteringar, tolkaRiksbank, valjNotering } from '../lib/kurstolk.ts';
import { sammanstall } from '../lib/omvarld.ts';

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

test('lägesbilden sätts ihop över flera turer, utan modellens förspel', () => {
  const t = (text) => ({ type: 'text', text });
  const sok = (url) => ({ type: 'web_search_tool_result', content: [{ type: 'web_search_result', title: 'T', url }] });
  const { text, kallor } = sammanstall([
    t('Jag söker efter nyheter.'), sok('https://a.se/1'), t('## Läget\nRiksbanken '),
    { type: 'web_search_tool_result', content: { type: 'web_search_tool_result_error' } },
    sok('https://a.se/1'), sok('javascript:alert(1)'), t('höjde räntan'), t('.'),
  ]);
  assert.equal(text, '## Läget\nRiksbanken höjde räntan.');
  assert.deepEqual(kallor, [{ titel: 'T', url: 'https://a.se/1' }]);
});
