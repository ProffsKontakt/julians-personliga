import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fondrad, ranterad, tolkaFondfakta, tolkaRantebana, tolkaSerie, valutarad } from '../lib/fakta.ts';

const o = (date, value) => ({ date, value });

test('kronan: kursen nu och ändringen från rätt dag, även när dagen var stängd', () => {
  const s = tolkaSerie([
    o('2026-12-23', 11), o('2025-12-30', 10), o('2026-01-02', 9), o('2026-09-22', 8), o('2026-11-20', 12.5),
  ]);
  assert.equal(
    valutarad('En dollar', s),
    '- En dollar: 11,00 kr 2026-12-23. −12,0 % en månad (12,50 kr 2026-11-20), ' +
      '+37,5 % tre månader (8,00 kr 2026-09-22), +10,0 % hittills 2026 (10,00 kr 2025-12-30)',
  );
});

test('en jämförelse som serien inte räcker till utelämnas', () => {
  assert.equal(valutarad('En euro', tolkaSerie([o('2026-12-23', 11.2)])).includes('%'), false);
});

test('räntebanan: den senaste prognosen, och bara kvartalen framåt', () => {
  const v = (dag, value) => ({
    metadata: { policy_round_end_dtm: dag },
    observations: [{ dt: '2026-09-30', value: 1.75 }, { dt: '2026-12-31', value }, { dt: '2027-03-31', value: 2.01 }],
  });
  const bana = tolkaRantebana({ data: [{ vintages: [v('2026-09-23', 1.5), v('2026-12-16', 1.89), v('2025-12-17', 1)] }] });
  assert.equal(
    ranterad({ datum: '2026-12-23', varde: 2 }, bana, '2026-12-24'),
    '- Riksbankens styrränta: 2,00 % 2026-12-23. Riksbankens egen prognos från 2026-12-16, snitt per kvartal: ' +
      '2026 kv4 1,89 %, 2027 kv1 2,01 %',
  );
  assert.equal(ranterad({ datum: '2026-12-23', varde: 2 }, null, '2026-12-24').includes('prognos'), false);
});

test('fondens faktablad: saknade perioder hoppas över, störst först', () => {
  const f = tolkaFondfakta({
    isin: 'SE0000000001', name: 'Fonden', navDate: '2026-12-22T00:00:00', productFee: 1.31,
    developmentThisYear: -2.04, developmentFiveYears: null,
    countryChartData: [{ name: 'Sverige', y: 3 }, { name: 'USA', y: 70.97 }], holdingChartData: null,
  });
  assert.equal(
    fondrad(f),
    '- Fonden (SE0000000001), kurs per 2026-12-22\n  Avgift per år: 1,31 %\n' +
      '  Utveckling i kronor efter avgift: hittills i år −2,0 %\n  Störst länder: USA 71,0 %, Sverige 3,0 %',
  );
});

test('ett okänt format kastas, aldrig en tom rad', () => {
  for (const s of [null, [], {}, [{ date: 'x', value: 1 }], [{ date: '2026-01-01', value: '1' }]]) {
    assert.throws(() => tolkaSerie(s));
    assert.throws(() => tolkaRantebana(s));
    assert.throws(() => tolkaFondfakta(s));
  }
});
