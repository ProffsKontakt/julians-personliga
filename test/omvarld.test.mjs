import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexrad, kpifrad, nivarad, tolkaFred } from '../lib/fakta.ts';
import { giltigaKallor, numrera } from '../lib/omvarld.ts';

const LANG = 'Riksbanken höll räntan stilla. '.repeat(8);
const t = (text, ...url) => ({ type: 'text', text, citations: url.map((u) => ({ url: u, title: u.slice(-1) })) });
const sokning = (...url) => ({ type: 'web_search_tool_result', content: url.map((u) => ({ type: 'web_search_result', title: `Titel ${u.slice(-1)}`, url: u })) });

test('källorna får samma nummer hos alla sökare, och förspelet är borta', () => {
  const { texter, kallor, citat, belagda } = numrera([
    [t('Jag söker efter nyheter.'), sokning('https://a.se/1'), t(LANG, 'https://a.se/1'), t('Punkt två', 'https://a.se/2', 'javascript:alert(1)')],
    [{ ...t(LANG), citations: [{ url: 'https://a.se/2', title: '2', cited_text: 'Oförändrad.' }] }],
  ]);
  assert.deepEqual([citat, belagda], [['', ' Oförändrad.'], [true, true]]);
  assert.equal(texter[0], `${LANG} [1]Punkt två [2]`);
  assert.equal(texter[1], `${LANG} [2]`);
  assert.deepEqual(kallor.map((k) => k.url), ['https://a.se/1', 'https://a.se/2']);
});

test('en källa över taket får inget nummer, och taket går att höja', () => {
  const sokare = [[t(LANG, 'https://a.se/1', 'https://a.se/2')], [t(LANG, 'https://a.se/3')]];
  assert.deepEqual(numrera(sokare, 2).belagda, [true, false]);
  assert.deepEqual(numrera(sokare, 3).belagda, [true, true]);
});

test('utan hänvisningar följer de lästa källorna med, och ett halvt svar räknas', () => {
  const { texter, belagda } = numrera([[sokning('https://a.se/1'), t(LANG)], [t(LANG), { type: 'server_tool_use' }], [t('För kort.')]]);
  assert.match(texter[0], /Lästa källor: \[1\] Titel 1$/);
  assert.equal(texter[1], LANG.trim());
  assert.equal(texter[2], '');
  assert.deepEqual(belagda, [false, false, false]);
  assert.deepEqual(giltigaKallor([1, 1, 3, 0, 1.5, 2], 2), [1, 2]);
});

test('räntor, index och inflation blir rader, och okänt format kastar', () => {
  const serie = tolkaFred('observation_date,DGS10\n2025-12-22,4.10\n2026-11-20,4.50\n2026-12-01,.\n2026-12-22,4.62\n');
  assert.equal(nivarad('USA 10 år', serie), '- USA 10 år: 4,62 % 2026-12-22. 4,50 % för en månad sedan, 4,10 % för tre månader sedan, 4,10 % för ett år sedan');
  assert.throws(() => tolkaFred('<html>'), /Okänt format/);
  const index = { quote: { last: 110, timeOfLast: Date.parse('2026-12-23T16:00:00Z') }, historicalClosingPrices: { oneMonth: 100, oneYear: 88 } };
  assert.equal(indexrad(index, 'OMXS30'), '- OMXS30: 110 2026-12-23. +10,0 % en månad, +25,0 % ett år');
  assert.throws(() => indexrad({}, 'X'), /Okänt format/);
  const scb = {
    columns: [{ text: 'månad' }, { text: 'KPIF' }, { text: 'KPIF, 12-månadsförändring, procent' }],
    data: [{ key: ['2026M10'], values: ['1', '2.1'] }, { key: ['2026M11'], values: ['1', '1.9'] }],
  };
  assert.match(kpifrad(scb), /2,1 % 2026-10, 1,9 % 2026-11/);
  assert.throws(() => kpifrad({ columns: [], data: [] }), /Okänt format/);
});
