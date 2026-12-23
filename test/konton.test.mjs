import assert from 'node:assert/strict';
import test from 'node:test';
import { kontotext, perKonto } from '../lib/konton.ts';

const banker = [{ id: 'b', namn: 'Banken' }];
const konton = [
  { id: 'k1', bankId: 'b', namn: 'Ett', typ: 'ISK' },
  { id: 'k2', bankId: 'b', namn: 'Två', typ: 'KF' },
];

test('per konto: överföringar flyttar egna pengar, utdelning och skatt gör det inte', () => {
  const flode = (type, amount, kontoId, tillKontoId) => ({ id: type, date: '2026-01-01', type, amount, account: 'ISK', kontoId, tillKontoId });
  const ut = perKonto(
    konton,
    [{ holding: { kontoId: 'k1' }, marketValue: 700 }, { holding: {}, marketValue: 50 }],
    [flode('insattning', 1000, 'k1'), flode('uttag', 100, 'k1'), flode('overforing', 300, 'k1', 'k2'),
      flode('utdelning', 40, 'k1'), flode('skatt', 10, 'k2'), flode('insattning', 9, undefined)],
  );
  assert.deepEqual(ut.get('k1'), { innehav: 1, varde: 700, netto: 600, harFloden: true });
  assert.deepEqual(ut.get('k2'), { innehav: 0, varde: 0, netto: 300, harFloden: true });
});

test('per konto: utan insättningar är netto okänt, inte noll', () => {
  assert.equal(perKonto(konton, [], []).get('k1').harFloden, false);
});

test('kontotext säger när inget konto är valt', () => {
  assert.equal(kontotext({ kontoId: 'k1', account: 'ANNAT' }, banker, konton), 'Banken · Ett');
  assert.equal(kontotext({ kontoId: 'borta', account: 'ISK' }, banker, konton), 'ISK, inget konto valt');
  assert.equal(kontotext({ account: 'ANNAT' }, banker, konton), 'inget konto valt');
});
