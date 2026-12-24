import assert from 'node:assert/strict';
import test from 'node:test';
import { exposureBy } from '../lib/analytics.ts';
import { cashPaKonton, kontotext, medCash, perKonto } from '../lib/konton.ts';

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

test('cash: noll kronor är känt, ett konto utan belopp är okänt', () => {
  const med = [{ ...konton[0], cash: 0 }, { ...konton[1], cash: 250.5 }, { ...konton[0], id: 'k3' }];
  assert.deepEqual(cashPaKonton(med), { summa: 250.5, kanda: 2, okanda: 1 });
  assert.deepEqual(cashPaKonton([]), { summa: 0, kanda: 0, okanda: 0 });
});

test('cash räknas in i andelarna', () => {
  const h = { kind: 'fond', quantity: 3, avgCost: 100, currency: 'SEK', tags: [] };
  assert.deepEqual(exposureBy([h], 'currency', { SEK: 1 }, [{ label: 'SEK', value: 100 }]), [{ label: 'SEK', value: 400, share: 1 }]);
  assert.deepEqual(exposureBy([h], 'kind', { SEK: 1 }, [{ label: 'cash', value: 100 }]).map((e) => [e.label, e.share]), [['fond', 0.75], ['cash', 0.25]]);
});

test('kontotext säger när inget konto är valt', () => {
  assert.equal(kontotext({ kontoId: 'k1', account: 'ANNAT' }, banker, konton), 'Banken · Ett');
  assert.equal(kontotext({ kontoId: 'borta', account: 'ISK' }, banker, konton), 'ISK, inget konto valt');
  assert.equal(kontotext({ account: 'ANNAT' }, banker, konton), 'inget konto valt');
});

test('cashen följer med det som händer efter att den skrevs in, aldrig det som hänt före', () => {
  const satt = '2026-12-24T10:00:00Z';
  const k = [{ ...konton[0], saldo: 100, saldoPer: '2026-12-24', saldoSatt: satt }, { ...konton[1], saldo: 0, saldoPer: '2026-12-24', saldoSatt: satt }];
  const rad = (type, amount, date, extra = {}) => ({ id: type + date, type, amount, date, account: 'ISK', kontoId: 'k1', skapad: '2026-12-24T11:00:00Z', ...extra });
  const cash = (...floden) => medCash(k, floden).map((x) => x.cash);
  // En gammal insättning som läggs in i efterhand är redan med i det inskrivna.
  assert.deepEqual(cash(rad('insattning', 10_000, '2026-10-15')), [100, 0]);
  assert.deepEqual(cash(rad('insattning', 10_000, '2026-12-25')), [10_100, 0]);
  // Samma dag avgör klockslaget.
  assert.deepEqual(cash(rad('insattning', 10_000, '2026-12-24')), [10_100, 0]);
  assert.deepEqual(cash(rad('insattning', 10_000, '2026-12-24', { skapad: '2026-12-24T09:00:00Z' })), [100, 0]);
  assert.deepEqual(cash(rad('overforing', 60, '2026-12-25', { tillKontoId: 'k2' })), [40, 60]);
  assert.deepEqual(
    cash(rad('kop', 80, '2026-12-25'), rad('salj', 30, '2026-12-26'), rad('utdelning', 5, '2026-12-26'), rad('skatt', 2, '2026-12-26'), rad('avgift', 1, '2026-12-26'), rad('ranta', 0.5, '2026-12-26'), rad('uttag', 10, '2026-12-26')),
    [42.5, 0],
  );
  assert.equal(medCash(konton, [rad('insattning', 5, '2026-12-25')])[0].cash, undefined, 'okänd cash blev känd av en insättning');
});
