import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  affarstabell, datumordning, gissaKolumner, gissaStatus, statustexter, tolkaAffarer, tolkaBelopp, tolkaDatum,
} from '../lib/affarsimport.ts';
import { lasText, tillCsv, tolkaTabell } from '../lib/tabell.ts';

const las = (text, val = {}) => {
  const [r, ...rader] = tolkaTabell(text);
  const kol = gissaKolumner(r.celler);
  const statusar = Object.fromEntries(statustexter(rader, kol).map((t) => [t.nyckel, gissaStatus(t.text)]));
  return tolkaAffarer(rader, kol, statusar, { companyId: 'c', inklMoms: false, befintliga: [], ...val });
};

test('CSV: citattecken, radbrytning i cell, tomma rader och rätt radnummer', () => {
  assert.deepEqual(tolkaTabell('\uFEFFa;b\r\n"x;1";"han sa ""hej""\nigen"\r\n;\r\n1,5;2'), [
    { nr: 1, celler: ['a', 'b'] },
    { nr: 2, celler: ['x;1', 'han sa "hej"\nigen'] },
    { nr: 4, celler: ['1,5', '2'] },
  ]);
  assert.deepEqual(tolkaTabell('a\tb, c\n1\t2')[0].celler, ['a', 'b, c']);
});

test('å, ä och ö överlever Excels gamla teckenkodning', () => {
  assert.equal(lasText(Uint8Array.from([0x56, 0xe4, 0x72, 0x64, 0x65]).buffer), 'Värde');
  assert.equal(lasText(new TextEncoder().encode('Värde').buffer), 'Värde');
});

test('kolumner och statusar känns igen, utan att samma kolumn används två gånger', () => {
  assert.deepEqual(gissaKolumner(['Deal Name', 'Company', 'Amount', 'Deal Stage', 'Create Date', 'Close Date']), {
    titel: 0, kund: 1, varde: 2, status: 3, oppnad: 4, stangd: 5,
  });
  assert.deepEqual(gissaKolumner(['Kund', 'Värde (kr)', 'Kostnad']), { kund: 0, varde: 1, rorligKostnad: 2 });
  assert.equal(gissaStatus('Closed Won'), 'vunnen');
  assert.equal(gissaStatus('Förhandling'), 'forhandling');
  assert.equal(gissaStatus('Platsbesök'), undefined);
});

test('datum som kan läsas på två sätt avgörs av kolumnen, eller inte alls', () => {
  assert.equal(datumordning(['1/2/2026', '25/2/2026']), 'dm');
  assert.equal(datumordning(['1/2/2026', '2/25/2026']), 'md');
  assert.equal(datumordning(['1/2/2026']), null);
  assert.equal(datumordning(['25/2/2026', '2/25/2026']), null);
  assert.equal(tolkaDatum('1/2/2026', 'md'), '2026-01-02');
  assert.equal(tolkaDatum('1.2.2026', datumordning(['1.2.2026'])), '2026-02-01');
  assert.equal(tolkaDatum('1/2/2026', null), undefined);
  assert.equal(tolkaDatum('2026-02-03 14:30', null), '2026-02-03');
  assert.equal(tolkaDatum('20260203', null), '2026-02-03');
  assert.equal(tolkaDatum('2026-02-31', null), undefined);
});

test('belopp med kr läses, tvetydiga tusental gör det inte', () => {
  assert.equal(tolkaBelopp('12 500 kr'), 12500);
  assert.equal(tolkaBelopp('SEK 12500.50'), 12500.5);
  assert.equal(tolkaBelopp('12500:-'), 12500);
  assert.equal(tolkaBelopp('12,500'), undefined);
  assert.equal(tolkaBelopp('12.500'), undefined);
});

const RUBRIK = 'Kund;Affär;Status;Värde;Kostnad;Sannolikhet;Skapad;Stängd';

test('en rad som inte går att läsa hoppas över med rad och skäl, resten följer med', () => {
  const u = las(`${RUBRIK}
Brf Eken;Laddstolpar;Vunnen;125 000 kr;80 000;;2026-01-10;2026-02-01
Brf Asken;Solceller;Offert;90000;;50 %;2026-03-01;2026-12-31
;Summa;;215000;;;;
Brf Linden;Batteri;Vunnen;50000;;;2026-03-01;
Brf Almen;Batteri;Platsbesök;50000;;;2026-03-01;
Brf Boken;Batteri;Lead;50000;;0,5;2026-03-01;`);
  assert.deepEqual(u.affarer.map((d) => [d.kund, d.status, d.varde, d.rorligKostnad, d.sannolikhet, d.stangd]), [
    ['Brf Eken', 'vunnen', 125000, 80000, undefined, '2026-02-01'],
    // Ett förväntat slutdatum på en öppen affär är inget stängningsdatum.
    ['Brf Asken', 'offert', 90000, 0, 50, undefined],
  ]);
  assert.equal(u.utanKostnad, 1);
  assert.deepEqual(u.fel.map((f) => f.nr), [4, 5, 6, 7]);
  assert.match(u.fel[1].text, /Stängd/);
  assert.match(u.fel[2].text, /Platsbesök/);
});

test('moms räknas bort ur både värde och kostnad', () => {
  const [d] = las(`${RUBRIK}\nA;B;Lead;125000;62500;;2026-01-01;`, { inklMoms: true }).affarer;
  assert.deepEqual([d.varde, d.rorligKostnad], [100000, 50000]);
});

test('exporten går att läsa in igen, och då är allt dubbletter', () => {
  const { affarer } = las(`${RUBRIK}
"Eken; Brf";=1+1;Förlorad;1234,5;10,25;0;2026-01-10;2026-02-01
Asken;Sol;Lead;900;0;;2026-01-10;`);
  const csv = tillCsv(affarstabell(affarer));
  assert.match(csv, /;'=1\+1;/);
  const rena = affarer.map((d) => ({ ...d, titel: d.titel.replace('=', '') }));
  const om = las(tillCsv(affarstabell(rena)));
  assert.deepEqual(om.affarer, rena);
  const igen = las(tillCsv(affarstabell(rena)), { befintliga: rena });
  assert.deepEqual([igen.affarer.length, igen.dubbletter, igen.fel.length], [0, 2, 0]);
});
