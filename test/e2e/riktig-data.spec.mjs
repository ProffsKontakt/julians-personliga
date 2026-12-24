import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

async function loggaIn(page, vag) {
  await page.goto('/login');
  await page.fill('input[type=email]', `${randomUUID()}@example.com`);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.waitForURL('/');
  await page.goto(vag);
}
/** Spara som nedladdning, inte via telefonens delningsblad. */
const utanDelning = (page) => page.addInitScript(() => delete Navigator.prototype.canShare);

test('import: justera, lägg in, ångra och lägg in igen', async ({ page }) => {
  await loggaIn(page, '/foretag');
  await page.getByRole('button', { name: 'Importera från CRM eller Excel' }).click();
  const ark = page.locator('.k-sheet').filter({ hasText: 'Importera affärer' });
  await ark.locator('input[type=file]').setInputFiles({
    name: 'crm.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'Kund;Titel;Fas;V\xe4rde;Skapad;St\xe4ngd\r\nBrf Eken;Laddstolpar;Vunnen;125 000;2026-01-10;2026-02-01\r\nBrf Asken;Sol;Platsbes\xf6k;90 000;2026-03-01;\r\n',
      'latin1',
    ),
  });
  const kolla = page.locator('.k-sheet').filter({ hasText: 'Stämmer kolumnerna?' });
  await expect(kolla.getByLabel('Värde', { exact: true })).toHaveValue('3');
  await expect(kolla.getByText(/Status "Platsbesök" är inte vald/)).toBeVisible();
  await kolla.getByLabel('Platsbesök').selectOption('lead');
  await kolla.getByRole('button', { name: 'Lägg in 2' }).click();

  const klart = page.locator('.k-sheet').filter({ hasText: '2 affärer inlagda' });
  await klart.getByRole('button', { name: 'Ångra importen' }).click();
  // Efter ångra ligger filen kvar, och inget räknas som dubblett.
  await kolla.getByRole('button', { name: 'Lägg in 2' }).click();
  await klart.getByRole('button', { name: 'Klar' }).click();
  await page.getByRole('tab', { name: 'Affärer' }).click();
  await expect(page.getByRole('button', { name: /^Brf Eken · Laddstolpar/ })).toBeVisible();
  await expect(page.getByText('1 vunna', { exact: true })).toBeVisible();
  // Det egna leadet går fortfarande att nå och ändra.
  await expect(page.getByRole('button', { name: /^Brf Asken · Sol/ })).toBeVisible();
});

test('fler än 1 000 affärer: alla syns, exporteras och följer med i säkerhetskopian', async ({ page }) => {
  // 1 200 rader tar tid att rita när andra tester körs samtidigt.
  test.setTimeout(60_000);
  page.setDefaultTimeout(20_000);
  await utanDelning(page);
  await loggaIn(page, '/foretag');
  await page.getByRole('button', { name: 'Importera från CRM eller Excel' }).click();
  const rader = Array.from({ length: 1200 }, (_, i) => `Kund ${i}\tJobb\tLead\t100\t2026-01-01`);
  await page.getByPlaceholder('Klistra in cellerna här').fill(['Kund\tAffär\tStatus\tVärde\tSkapad', ...rader].join('\n'));
  await page.getByRole('button', { name: /^Lägg in 1\s200$/ }).click();
  await page.getByRole('button', { name: 'Klar' }).click();
  await page.reload();
  await expect(page.getByText(/^1200 affärer/).first()).toBeAttached({ timeout: 20_000 });

  await page.getByRole('tab', { name: 'Affärer' }).click();
  const [csv] = await Promise.all([
    page.waitForEvent('download', { timeout: 20_000 }),
    page.getByRole('button', { name: 'Till Excel' }).click(),
  ]);
  expect((await readFile(await csv.path(), 'utf8')).split('\r\n')).toHaveLength(1201);

  await page.goto('/konto');
  await page.getByRole('button', { name: 'Skapa säkerhetskopia' }).click();
  const [json] = await Promise.all([
    page.waitForEvent('download', { timeout: 20_000 }),
    page.getByRole('button', { name: /^Spara filen/ }).click(),
  ]);
  const kopia = JSON.parse(await readFile(await json.path(), 'utf8'));
  expect(kopia.tabeller.deals).toHaveLength(1200);
  expect(kopia.tabeller.exercises).toHaveLength(1);
  await expect(page.getByText(/Senast sparad på den här enheten: 20/)).toBeVisible();
});

test('en säkerhetskopia som inte blev hel lämnas aldrig ut', async ({ page }) => {
  await loggaIn(page, '/konto');
  await page.route('**/rest/v1/holdings**', (r) => r.fulfill({ status: 500, json: { message: 'trasig' } }));
  await page.getByRole('button', { name: 'Skapa säkerhetskopia' }).click();
  await expect(page.getByText(/Ingen kopia skapades.*trasig/)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Spara filen/ })).toHaveCount(0);
});

test('anslutningarna visas en och en, och kräver inloggning', async ({ page, playwright, baseURL }) => {
  const utloggad = await playwright.request.newContext({ baseURL });
  expect((await utloggad.get('/api/status')).status()).toBe(401);
  await utloggad.dispose();

  await page.route('**/api/status', (r) =>
    r.fulfill({
      json: {
        anslutningar: [
          { namn: 'Claude', anvands: 'Kvitton', ok: false, text: 'ANTHROPIC_API_KEY avvisades.' },
          { namn: 'Avanza', anvands: 'Kurser', ok: true, text: 'Svarar.' },
        ],
      },
    }),
  );
  await loggaIn(page, '/konto');
  await page.getByRole('button', { name: 'Prova anslutningarna' }).click();
  await expect(page.getByText('ANTHROPIC_API_KEY avvisades.')).toBeVisible();
  await expect(page.getByText('Svarar.')).toBeVisible();
});
