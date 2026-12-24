import assert from 'node:assert/strict';
import test from 'node:test';
import { exposureBy } from '../lib/analytics.ts';
import { cashPaKonton, kontotext, medCash, perKonto } from '../lib/konton.ts';

const banker = [{ id: 'b', namn: 'Banken' }];
const konton = [
  { id: 'k1', bankId: 'b', namn: 'Ett', typ: 'ISK' },
  { id: 'k2', bankId: 'b', namn: 'Två', typ: 'KF' },
];

const FX = { SEK: 1, USD: 10, EUR: 11, NOK: 1, DKK: 1.5 };
const innehav = (extra) => ({ id: 'h', kind: 'fond', name: 'F', quantity: 10, avgCost: 100, currency: 'SEK', kontoId: 'k1', tags: [], ...extra });
const flode = (type, amount, extra) => ({ id: type + amount, date: '2026-12-01', type, amount, account: 'ISK', kontoId: 'k1', skapad: '2026-12-01T10:00:00Z', ...extra });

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
  const cash = (...floden) => medCash(k, floden, [], FX).map((x) => x.cash);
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
  // Innehav som låg där när beloppet skrevs in är redan betalda.
  assert.equal(medCash(k, [], [innehav({ kontoId: 'k1' })], FX)[0].cash, 100);
});

test('utan inskrivet belopp räknas cashen ut av insättningar och köp', () => {
  const kopt = { type: 'kop', holdingId: 'h', papper: 'F', antal: 10, anskaffning: 1000 };
  const cash = (floden, h = []) => {
    const { cash, saknas } = medCash(konton, floden, h, FX)[0];
    return { cash, saknas };
  };
  const satt = flode('insattning', 3000);
  assert.deepEqual(cash([]), { cash: 0, saknas: undefined });
  assert.deepEqual(cash([satt]), { cash: 3000, saknas: undefined });
  // Bara antal och GAV är inlagt: det är ändå betalt med kontots pengar.
  assert.deepEqual(cash([satt], [innehav()]), { cash: 2000, saknas: undefined });
  // Bokfört köp: kostnaden dras en gång, inte två.
  assert.deepEqual(cash([satt, flode('kop', 1000, kopt)], [innehav()]), { cash: 2000, saknas: undefined });
  // Hälften fanns före det bokförda köpet.
  assert.deepEqual(cash([satt, flode('kop', 1000, kopt)], [innehav({ quantity: 20 })]), { cash: 1000, saknas: undefined });
  // Andra kontons innehav rör inte det här.
  assert.deepEqual(cash([satt], [innehav({ kontoId: 'k2' })]), { cash: 3000, saknas: undefined });
  // Köpt för mer än som satts in: aldrig minus, utan så mycket som fattas.
  assert.deepEqual(cash([flode('insattning', 400)], [innehav()]), { cash: undefined, saknas: 600 });
  assert.deepEqual(cash([flode('insattning', 998)], [innehav()]), { cash: 0, saknas: undefined });
});

test('en försäljning lämnar pengarna och vinsten på kontot, även av det som aldrig bokfördes som köp', () => {
  const salj = (antal, amount, vinst, holdingId) =>
    flode('salj', amount, { id: `s${antal}`, holdingId, papper: 'F', antal, anskaffning: antal * 100, vinst });
  const cash = (floden, h) => medCash(konton, floden, h, FX)[0].cash;
  const satt = flode('insattning', 3000);
  // 10 à 100 kr, 4 sålda för 500: 3000 − 1000 + 500.
  assert.equal(cash([satt, salj(4, 500, 100, 'h')], [innehav({ quantity: 6 })]), 2500);
  // Resten sålt: innehavet är borta, raderna pekar inte längre på det.
  assert.equal(cash([satt, salj(4, 500, 100), salj(6, 700, 100)], []), 3200);
  const kop = flode('kop', 1000, { papper: 'F', antal: 10, anskaffning: 1000 });
  assert.equal(cash([satt, kop, salj(4, 500, 100), salj(6, 700, 100)], []), 3200);
});

test('utländska köp: bokförda räknas i kronorna de kostade, andra på dagens kurs', () => {
  const satt = flode('insattning', 30_000);
  const h = innehav({ currency: 'USD' });
  const utan = medCash(konton, [satt], [h], FX)[0];
  assert.deepEqual([utan.cash, utan.ungefar], [20_000, true]);
  const kop = flode('kop', 9_000, { holdingId: 'h', papper: 'F', antal: 10, anskaffning: 1000 });
  const med = medCash(konton, [satt, kop], [h], FX)[0];
  assert.deepEqual([med.cash, med.ungefar], [21_000, undefined]);
});
