import assert from 'node:assert/strict';
import { test } from 'node:test';
import { franKvitto, franTolkning, hinder, radsumma, tillKvitto, tomRad, tomtKvitto } from '../lib/kvittoutkast.ts';

let n = 0;
const id = () => `id-${++n}`;
const vara = {
  raw: 'NÖTFÄRS 12%', name: 'Nötfärs', brand: null, category: 'kott', quantity: 1, unit: 'st',
  weightGrams: 500, volumeMl: null, totalPrice: 64.9, discount: null, confidence: 0.4,
};
const tolkat = (o) => franTolkning({ store: 'ICA', purchasedAt: '2026-12-01', total: 64.9, warnings: [], items: [vara], ...o }, id);

test('ett oläsligt datum lämnas tomt och hindrar sparandet, aldrig dagens datum', () => {
  for (const purchasedAt of ['', 'okänt', '2026-12']) {
    const k = tolkat({ purchasedAt });
    assert.equal(k.purchasedAt, '');
    assert.match(hinder(k), /datum/);
  }
  assert.equal(hinder(tolkat({})), null);
});

test('ett sparat kvitto går oförändrat genom formuläret', () => {
  const sparat = tillKvitto(tolkat({}));
  assert.equal(sparat.items[0].totalPrice, 64.9);
  assert.equal(sparat.items[0].volumeMl, undefined);
  assert.deepEqual(tillKvitto(franKvitto(sparat)), sparat);
});

test('varje fel i en rad förklaras, och inget otolkbart blir noll', () => {
  const med = (o) => hinder({ ...tomtKvitto('k', '2026-12-01'), store: 'ICA', total: '10', rader: [{ ...tomRad('r'), name: 'Ost', price: '10', ...o }] });
  assert.equal(med({}), null);
  assert.match(med({ name: ' ' }), /heter/);
  assert.match(med({ price: '' }), /priset för Ost/);
  assert.match(med({ price: 'tio' }), /går inte att tolka/);
  assert.match(med({ quantity: '0' }), /större än noll/);
  assert.match(med({ weight: '1.250' }), /Vikten/);
  assert.equal(med({ price: '-5,50' }), null, 'pant och rabatt får vara negativa');
});

test('radsumman räknas i ören', () => {
  assert.equal(radsumma(['0,1', '0,2', 'x'].map((price, i) => ({ ...tomRad(`${i}`), price }))), 0.3);
});
