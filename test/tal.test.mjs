import assert from 'node:assert/strict';
import { test } from 'node:test';
import { talTillText, tolkaTal } from '../lib/tal.ts';
import { daysAgo, today } from '../lib/utils.ts';

const fall = [
  ['1 250', 1250],
  ['1\u00a0250', 1250],
  ['1\u202f250,50', 1250.5],
  ['120 000', 120000],
  ['82,5', 82.5],
  ['82.5', 82.5],
  ['82,', 82],
  ['0.125', 0.125],
  ['1.250,50', 1250.5],
  ['1.250.000', 1250000],
  ['1234.567', 1234.567],
  ['−5', -5],
  // Tvetydigt eller trasigt: hellre inget svar än fel svar.
  ['1.250', undefined],
  ['12 5', undefined],
  ['1,250.50', undefined],
  ['12abc', undefined],
  ['1e5', undefined],
  [',', undefined],
  ['', undefined],
];
for (const [text, svar] of fall) {
  test(`tolkaTal(${JSON.stringify(text)})`, () => assert.equal(tolkaTal(text), svar));
}

test('ett sparat tal överlever en vända genom formuläret', () => {
  for (const n of [0.5, 1.125, 82.5, 1250, 1234567.891]) {
    assert.equal(tolkaTal(talTillText(n)), n);
  }
});

test('dagens datum följer svensk tid, inte UTC', () => {
  assert.equal(today(new Date('2026-12-31T23:30:00Z')), '2027-01-01');
  assert.equal(today(new Date('2026-06-30T22:30:00Z')), '2026-07-01');
  assert.equal(today(new Date('2026-06-30T21:30:00Z')), '2026-06-30');
});

test('daysAgo räknar kalenderdagar över sommartidsskiftet', () => {
  assert.equal(daysAgo(1, new Date('2026-03-29T22:30:00Z')), '2026-03-29');
  assert.equal(daysAgo(30, new Date('2026-12-31T23:30:00Z')), '2026-12-02');
});
