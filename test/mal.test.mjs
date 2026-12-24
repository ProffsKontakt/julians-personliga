import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aktuelltMal, mallage } from '../lib/mal.ts';

const affar = (stangd, varde, o = {}) => ({ status: 'vunnen', varde, rorligKostnad: varde * 0.8, stangd, oppnad: stangd, ...o });
const kostnad = (manad, belopp) => ({ manad, belopp });
const mal = { id: 'a', companyId: 'b', namn: 'Året', start: '2026-01', slut: '2026-10', ordervarde: 10_000, marginal: 10 };
const nara = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

test('takten räknas på hela månader och behovet på tiden som är kvar', () => {
  const l = mallage(
    mal,
    [
      affar('2026-01-10', 500), // Äldre än tre hela månader: med i summan, inte i takten.
      affar('2026-02-10', 300), affar('2026-03-10', 300), affar('2026-04-10', 300),
      affar('2026-04-11', 300, { status: 'fakturerad' }),
      affar('2026-05-10', 300),
      affar('2026-05-10', 9_000, { status: 'forlorad' }),
      affar('2025-12-31', 9_000), // Före perioden.
    ],
    [], '2026-05-31',
  );
  assert.equal(l.vunnet, 2_000);
  assert.equal(l.antal, 6);
  assert.equal(l.fakturerat, 300);
  assert.equal(l.kvar, 8_000);
  assert.equal(l.manaderKvar, 5);
  assert.equal(l.tid, 0.5);
  assert.deepEqual(l.takt, { varde: 400, antal: 4 / 3, manader: 3 });
  assert.equal(l.behov.varde, 1_600);
  nara(l.behov.antal, 1_600 / 300);
  assert.equal(l.prognos, 4_000);
  assert.deepEqual(l.manader.map((m) => m.varde), [500, 300, 300, 600, 300]);
});

test('täckningsgraden på resten leder till marginalmålet', () => {
  const deals = ['01', '02', '03', '04', '05'].map((m) => affar(`2026-${m}-10`, 1_000));
  const fasta = ['01', '02', '03', '04'].map((m) => kostnad(`2026-${m}`, 100)).concat(kostnad('2026-05', 40));
  const l = mallage(mal, deals, fasta, '2026-05-31');
  nara(l.tg, 20);
  assert.equal(l.resultat, 1_000 - 440);
  assert.equal(l.fastaPerManad, 100);
  // Bidraget som finns, plus resten, minus tio månader fasta kostnader ska bli 10 procent.
  nara((1_000 + (l.tgResten / 100) * l.kvar - 10 * 100) / 10_000, 0.1);
});

test('en affär utan känd kostnad räknas som vunnen men drar inte upp täckningsgraden', () => {
  const okand = { ...affar('2026-01-20', 500), ursprung: 'crm', kostnadOkand: true };
  const l = mallage(mal, [affar('2026-01-10', 1_000), okand], [kostnad('2026-01', 50)], '2026-02-10');
  assert.deepEqual([l.vunnet, l.utanKostnad, l.resultat], [1_500, 1, 150]);
  nara(l.tg, 20);
});

test('en månad där kostnader ser ut att saknas pekas ut och drar inte ner antagandet', () => {
  const deals = ['01', '02', '03', '04'].map((m) => affar(`2026-${m}-10`, 1_000));
  const l = mallage(mal, deals, [kostnad('2026-02', 100), kostnad('2026-03', 110), kostnad('2026-04', 20), kostnad('2026-05', 5)], '2026-05-15');
  assert.deepEqual(l.tveksamma, ['2026-04']);
  assert.equal(l.fastaPerManad, 100);
});

test('det som inte går att veta utelämnas', () => {
  const tomt = mallage(mal, [], [], '2026-01-15');
  for (const f of ['takt', 'prognos', 'tg', 'resultat', 'marginal', 'tgResten']) assert.equal(tomt[f], undefined, f);
  assert.equal(tomt.behov.antal, undefined);

  // Före start: hela perioden är kvar. Efter slutet: inget behov och ingen prognos.
  const fore = mallage(mal, [affar('2025-11-10', 100)], [], '2025-12-10');
  assert.deepEqual([fore.tid, fore.manaderKvar, fore.vunnet, fore.manader.length], [0, 10, 0, 0]);
  const efter = mallage(mal, [affar('2026-05-10', 100)], [kostnad('2026-05', 10)], '2026-12-10');
  assert.deepEqual([efter.tid, efter.behov, efter.prognos, efter.tgResten], [1, undefined, undefined, undefined]);
  assert.equal(mallage(mal, [affar('2026-05-10', 20_000)], [], '2026-05-15').kvar, 0);
});

test('det pågående målet visas först, sedan nästa, sedan det senaste', () => {
  const nasta = { ...mal, id: 'n', start: '2026-11', slut: '2027-10' };
  assert.equal(aktuelltMal([nasta, mal], '2026-05').id, 'a');
  assert.equal(aktuelltMal([nasta, mal], '2026-11').id, 'n');
  assert.equal(aktuelltMal([nasta, mal], '2029-01').id, 'n');
  assert.equal(aktuelltMal([], '2026-05'), undefined);
});
