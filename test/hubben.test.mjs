import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hamtaHubben, tolkaHubben } from '../lib/crm/hubben.ts';
import { kostnadOkand } from '../lib/foretag.ts';

const vunnen = {
  id: 'a', kund: 'K', titel: 'T', status: 'vunnen', belopp: 1000, rorlig_kostnad: 400,
  oppnad: '2026-09-01', stangd: '2026-10-01', ungefar: false,
};
const oppen = { ...vunnen, id: 'b', status: 'offert', rorlig_kostnad: null, stangd: null };
const manad = { manad: '2026-12', fasta: 10, loner: 20, leads: 0, pagaende: true };
const svar = (affarer, manader = [manad]) => ({ version: 1, affarer, manader });

test('affärer och månader blir rader', () => {
  const r = tolkaHubben(svar([vunnen, { ...vunnen, id: 'c', status: 'forlorad', rorlig_kostnad: null, ungefar: true }, oppen]));
  assert.deepEqual(r.affarer.map((a) => [a.extern_id, a.varde, a.rorlig_kostnad, a.stangd, !!a.note]), [
    ['a', 1000, 400, '2026-10-01', false],
    ['c', 1000, 0, '2026-10-01', true],
    ['b', 1000, 0, null, false],
  ]);
  assert.deepEqual(r.kostnader.map((k) => [k.extern_id, k.kategori, k.belopp]), [
    ['2026-12:fasta', 'ovrigt', 10],
    ['2026-12:loner', 'loner', 20],
    ['2026-12:leads', 'marknadsforing', 0],
  ]);
});

const innehall = {
  produkter: ['sol', 'batteri'], batteri: { marke: 'Märke', modell: null, kwh: 10 }, paneler: 12,
  rader: [{ kategori: 'Batteri', namn: 'B', antal: 1 }],
};

test('säljare och innehåll följer med, och ett äldre svar utan dem godtas', () => {
  const [ny, gammal] = tolkaHubben(
    svar([{ ...vunnen, saljare: 'S', kalla: 'Mässa', innehall }, oppen]),
  ).affarer;
  assert.deepEqual([ny.saljare, ny.kalla, ny.innehall], ['S', 'Mässa', innehall]);
  assert.deepEqual([gammal.saljare, gammal.kalla, gammal.innehall], [null, null, null]);
});

test('ett svar som inte stämmer avvisas helt', () => {
  const fel = [
    null,
    { error: 'internal' },
    svar([]),
    svar([vunnen], []),
    svar([vunnen, vunnen]),
    svar([vunnen], [manad, manad]),
    { ...svar([vunnen]), version: 2 },
    svar([vunnen, { ...oppen, stangd: '2026-10-01' }]),
    svar([{ ...vunnen, stangd: null }]),
    svar([{ ...vunnen, stangd: '2026-08-01' }]),
    svar([{ ...vunnen, rorlig_kostnad: null }]),
    svar([{ ...vunnen, belopp: '1000' }]),
    svar([{ ...vunnen, belopp: -1 }]),
    svar([{ ...vunnen, oppnad: '2026-13-01' }]),
    svar([{ ...vunnen, status: 'annat' }]),
    svar([{ ...vunnen, innehall: { ...innehall, produkter: ['annat'] } }]),
    svar([{ ...vunnen, innehall: { ...innehall, rader: null } }]),
  ];
  for (const f of fel) assert.throws(() => tolkaHubben(f), JSON.stringify(f));
});

test('täckningsbidraget är okänt bara för hubbens ovunna affärer', () => {
  assert.equal(kostnadOkand({ ursprung: 'crm', status: 'offert' }), true);
  assert.equal(kostnadOkand({ ursprung: 'crm', status: 'forlorad' }), true);
  assert.equal(kostnadOkand({ ursprung: 'crm', status: 'fakturerad' }), false);
  assert.equal(kostnadOkand({ ursprung: 'manuell', status: 'offert' }), false);
});

test('nyckeln skickas bara över https, och utan variabler sägs det rent ut', async (t) => {
  const anrop = t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 401 }));
  t.mock.method(console, 'error', () => {});
  t.after(() => {
    delete process.env.HUBB_URL;
    delete process.env.HUBB_NYCKEL;
  });
  await assert.rejects(hamtaHubben({ medKod: false }), /tvåfaktor/);
  await assert.rejects(hamtaHubben({ medKod: true }), /HUBB_URL och HUBB_NYCKEL saknas/);
  process.env.HUBB_NYCKEL = 'x';
  process.env.HUBB_URL = 'http://exempel.se/api';
  await assert.rejects(hamtaHubben({ medKod: true }), /https/);
  assert.equal(anrop.mock.callCount(), 0);
  process.env.HUBB_URL = 'https://exempel.se/api';
  await assert.rejects(hamtaHubben({ medKod: true }), /godtog inte nyckeln/);
  assert.equal(anrop.mock.calls[0].arguments[1].redirect, 'error');
});
