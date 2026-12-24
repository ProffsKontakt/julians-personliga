import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

// En annan tidszon än servern: skiljer sig den första bilden åt måste React rita om allt.
test.use({ timezoneId: 'Europe/Stockholm' });

async function medEnAffar(page) {
  await page.goto('/login');
  await page.fill('input[type=email]', `${randomUUID()}@example.com`);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.waitForURL('/');
  await page.goto('/foretag');
  await page.getByRole('button', { name: 'Lägg till affär' }).click();
  const ark = page.locator('.k-sheet').filter({ hasText: 'Ny affär' });
  await ark.getByLabel('Kund').fill('Kund A');
  await ark.getByLabel('Vad').fill('Jobb');
  await ark.getByLabel('Värde (ex moms)').fill('125 000');
  await ark.getByLabel('Rörlig kostnad').fill('0');
  await ark.getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(page.getByText(/^1 affärer/).first()).toBeAttached();
}

test('siffrorna finns redan i det servern skickar, och webbläsaren läser dem inte igen', async ({
  page,
}) => {
  await medEnAffar(page);
  const fel = [];
  const lasningar = [];
  page.on('console', (m) => m.type() === 'error' && fel.push(m.text()));
  page.on('pageerror', (e) => fel.push(e.message));
  page.on('request', (r) => r.url().includes('/rest/v1/') && lasningar.push(r.url()));

  for (const vag of ['/', '/foretag', '/kapital', '/kvitton', '/kraft', '/tankar', '/konto']) {
    const svar = await page.goto(vag);
    if (vag === '/foretag') expect(await svar.text()).toMatch(/1 affärer/);
    expect(svar.headers()['cache-control']).toContain('no-store');
    await page.waitForLoadState('networkidle');
  }
  expect(lasningar).toEqual([]);
  expect(fel).toEqual([]);
});

test('flikbyte frågar inte servern, och förhämtningen bär ingen data', async ({ page }) => {
  await medEnAffar(page);
  const kroppar = [];
  page.on('response', (r) => {
    if (r.url().includes('_rsc=')) kroppar.push(r.text().catch(() => ''));
  });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const forhamtat = await Promise.all(kroppar);
  expect(forhamtat.length).toBeGreaterThan(0);
  for (const kropp of forhamtat) expect(kropp).not.toContain('Kund A');

  const anrop = [];
  // Undersidornas förhämtning i bakgrunden är inget man väntar på.
  page.on('request', (r) => /\/(foretag|kapital)\/\w+\?_rsc=/.test(r.url()) || anrop.push(r.url()));
  const meny = page.getByRole('navigation', { name: 'Huvudmeny' });
  for (const [flik, rubrik] of [['Företag', 'Testbolaget'], ['Kapital', 'Kapital'], ['Kraft', 'Kraft']]) {
    await meny.getByRole('link', { name: flik }).click();
    await expect(page.getByRole('heading', { name: rubrik, level: 1 }).first()).toBeVisible();
  }
  expect(anrop.filter((u) => !u.includes('/_next/static/'))).toEqual([]);
});

test('en sparning läser bara om det den ändrade', async ({ page }) => {
  await medEnAffar(page);
  const lasta = new Set();
  page.on('request', (r) => {
    if (r.method() === 'GET' && r.url().includes('/rest/v1/')) {
      lasta.add(new URL(r.url()).pathname.split('/').pop());
    }
  });
  await page.getByRole('tab', { name: 'Affärer' }).click();
  await page.getByRole('button', { name: /^Ta bort/ }).first().click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Ta bort' }).click();
  await expect(page.getByText(/^0 affärer/).first()).toBeAttached();
  expect([...lasta]).toEqual(['deals']);
});
