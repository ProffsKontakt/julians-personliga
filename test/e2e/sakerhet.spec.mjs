import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

async function loggaIn(page, email) {
  await page.goto('/login');
  await page.fill('input[type=email]', email);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
}

test('tvåfaktor: lösenordet ensamt räcker inte, varken för sidor eller API', async ({ page, browser }) => {
  const email = `${randomUUID()}@example.com`;
  await loggaIn(page, email);
  await page.waitForURL('/');
  await page.goto('/konto');
  await page.getByRole('button', { name: 'Slå på tvåfaktor' }).click();
  await page.getByLabel('Tvåfaktorskod').fill('000000');
  await page.getByRole('button', { name: 'Slå på', exact: true }).click();
  await expect(page.getByText(/Koden stämde inte/)).toBeVisible();
  await page.getByLabel('Tvåfaktorskod').fill('123456');
  await page.getByRole('button', { name: 'Slå på', exact: true }).click();
  await expect(page.getByText('Tvåfaktor är på')).toBeVisible();
  // Den session som just visade koden ska inte kastas ut.
  await page.goto('/kapital');
  await expect(page).toHaveURL('/kapital');

  const annan = await (await browser.newContext()).newPage();
  await loggaIn(annan, email);
  await expect(annan.getByLabel('Tvåfaktorskod')).toBeVisible();
  await annan.goto('/kapital');
  await expect(annan).toHaveURL(/\/login\?steg=kod&next=%2Fkapital/);
  expect((await annan.request.get('/api/borsdata/bolag?q=ab')).status()).toBe(401);

  await annan.getByLabel('Tvåfaktorskod').fill('111111');
  await annan.getByRole('button', { name: 'Fortsätt' }).click();
  await expect(annan.getByText(/Fel kod/)).toBeVisible();
  await annan.getByLabel('Tvåfaktorskod').fill('123456');
  await annan.getByRole('button', { name: 'Fortsätt' }).click();
  await expect(annan).toHaveURL('/kapital');
});

test('varje sida har CSP och fungerar under den', async ({ page }) => {
  const brott = [];
  page.on('console', (m) => /Content Security Policy/i.test(m.text()) && brott.push(m.text()));
  await loggaIn(page, `${randomUUID()}@example.com`);
  await page.waitForURL('/');
  for (const sida of ['/', '/foretag', '/kapital', '/kvitton', '/kraft', '/tankar', '/konto']) {
    const svar = await page.goto(sida);
    const h = svar.headers();
    expect(h['content-security-policy']).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic';/);
    expect(h['x-frame-options']).toBe('DENY');
    expect(h['access-control-allow-origin']).toBeUndefined();
    await page.waitForLoadState('networkidle');
  }
  expect(brott).toEqual([]);
  // Ett insmuget skript körs inte.
  await page.evaluate(() => {
    const s = document.createElement('div');
    s.innerHTML = '<img src=x onerror="window.hackad = true">';
    document.body.append(s);
  });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.hackad)).toBeUndefined();
});

test('sidoraden visar det inloggade kontots egen bokstav', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await loggaIn(page, `v${randomUUID()}@example.com`);
  await page.waitForURL('/');
  await expect(page.getByRole('complementary').getByRole('link', { name: 'Konto' })).toHaveText('V');
});
