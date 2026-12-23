import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arManad, bytFran, flyttaManad, galler, kostnaderPerManad } from '../lib/fastakostnader.ts';

const hyra = (extra) => ({
  id: 'a', companyId: 'b', manad: '2026-01', aterkommer: true, kategori: 'lokal', belopp: 100, createdAt: '', ...extra,
});
const manader = (rader) => rader.map((r) => r.manad);

test('flyttaManad går över årsskiften åt båda hållen', () => {
  assert.equal(flyttaManad('2026-12', 1), '2027-01');
  assert.equal(flyttaManad('2026-01', -1), '2025-12');
  assert.equal(flyttaManad('2026-05', -17), '2024-12');
});

test('en enstaka kostnad gäller bara sin månad', () => {
  const c = hyra({ aterkommer: false });
  assert.deepEqual(kostnaderPerManad([c], '2026-12'), [c]);
  assert.ok(galler(c, '2026-01') && !galler(c, '2026-02'));
});

test('en löpande kostnad belastar varje månad till och med nu', () => {
  assert.deepEqual(manader(kostnaderPerManad([hyra({ manad: '2025-11' })], '2026-02')), [
    '2025-11', '2025-12', '2026-01', '2026-02',
  ]);
});

test('sista månaden räknas med, men inget efter den', () => {
  const c = hyra({ slutar: '2026-03' });
  assert.deepEqual(manader(kostnaderPerManad([c], '2026-12')), ['2026-01', '2026-02', '2026-03']);
  assert.ok(galler(c, '2026-03') && !galler(c, '2026-04'));
});

test('en kostnad som inte börjat belastar ingen månad', () => {
  assert.deepEqual(kostnaderPerManad([hyra({ manad: '2027-01' })], '2026-12'), []);
});

test('nytt belopp lämnar tidigare månader orörda, utan lucka eller dubblett', () => {
  const rader = bytFran(hyra(), hyra({ belopp: 150 }), '2026-03', 'ny');
  assert.deepEqual(rader.map((r) => r.id), ['a', 'ny']);
  const ut = kostnaderPerManad(rader, '2026-04').map((r) => [r.manad, r.belopp]);
  assert.deepEqual(ut, [['2026-01', 100], ['2026-02', 100], ['2026-03', 150], ['2026-04', 150]]);
});

test('nytt belopp behåller den sista månaden', () => {
  const [, ny] = bytFran(hyra({ slutar: '2026-06' }), hyra({ belopp: 150, slutar: '2026-06' }), '2026-03', 'ny');
  assert.equal(ny.slutar, '2026-06');
});

test('arManad avvisar det en webbläsare utan månadsväljare kan släppa igenom', () => {
  for (const bra of ['2026-01', '2031-12']) assert.ok(arManad(bra));
  for (const fel of ['', '2026-13', '0202-01', 'jan 2026', '2026-1']) assert.ok(!arManad(fel));
});
