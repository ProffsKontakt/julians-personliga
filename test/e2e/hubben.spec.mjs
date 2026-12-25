import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

async function loggaIn(page, { kod = true, namn = '' } = {}) {
  await page.goto('/login');
  const email = `${namn}${randomUUID()}@example.com`;
  await page.fill('input[type=email]', email);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.waitForURL('/');
  if (kod) {
    await page.goto('/konto');
    await page.getByRole('button', { name: 'Slå på tvåfaktor' }).click();
    await page.getByLabel('Tvåfaktorskod').fill('123456');
    await page.getByRole('button', { name: 'Slå på', exact: true }).click();
    await expect(page.getByText('Tvåfaktor är på')).toBeVisible();
  }
  await page.goto('/foretag');
  return email;
}

test('koppla, se siffrorna, och koppla från', async ({ page }) => {
  await loggaIn(page);
  await page.getByRole('button', { name: 'Koppla', exact: true }).click();
  await expect(page.getByText('Kopplad till hubben')).toBeVisible();
  // 100 000 − 60 000 − 5 000 − 20 000 − 3 000
  await expect(page.getByText(/^12\s000\skr$/).first()).toBeVisible();
  // Vinstfrekvensen: två vunna av tre avgjorda.
  await expect(page.getByText('67 %').first()).toBeVisible();
  await expect(page.getByText(/20\s000\skr i 1 affär har okänd kostnad/)).toBeVisible();
  await expect(page.getByText('40 %', { exact: true })).toBeVisible();

  await page.getByRole('tab', { name: 'Affärer' }).click();
  await expect(page.locator('li').filter({ hasText: 'Hubbkund A' })).toContainText(/TB 40\s000/);
  await expect(page.getByRole('button', { name: /^Ta bort/ })).toHaveCount(0);
  // Bara det som är vunnet listas. Offerten och förlusten räknas i Översikt.
  await expect(page.getByText('2 vunna', { exact: true })).toBeVisible();
  await expect(page.getByText(/Hubbkund [BC]/)).toHaveCount(0);
  const okand = page.locator('li').filter({ hasText: 'Hubbkund D' });
  await expect(okand).toContainText('Kostnad okänd · TG saknas');
  await okand.getByRole('button').click();
  const kort = page.getByRole('dialog', { name: 'Kundkort' });
  await expect(kort.getByText('Okänd', { exact: true }).first()).toBeVisible();
  await expect(kort.getByText(/inte i täckningsbidraget/)).toBeVisible();
  await kort.getByRole('button', { name: 'Stäng' }).click();
  await expect(kort).toBeHidden();
  await page.locator('li').filter({ hasText: 'Hubbkund A' }).getByRole('button').click();
  await expect(kort.getByText('Ur leverantörsfakturor')).toBeVisible();
  await expect(kort.getByText(/^45\s000\skr$/)).toBeVisible();
  await expect(kort.getByText('Ur kalkylen, ingen faktura än')).toBeVisible();
  await expect(kort.getByText('Modell X')).toBeVisible();
  await expect(kort.getByText('15,36 kWh', { exact: true })).toBeVisible();
  await expect(kort.getByText('Säljare Ett')).toBeVisible();
  await expect(kort.getByText('Hämtad från hubben.')).toBeVisible();
  await expect(kort.getByRole('button', { name: 'Ändra affären' })).toHaveCount(0);
  await kort.getByRole('button', { name: 'Stäng' }).click();
  await expect(kort).toBeHidden();

  await page.getByRole('tab', { name: 'Analys' }).click();
  await expect(page).toHaveURL('/foretag/analys');
  await expect(page.getByText('1 av 1', { exact: true })).toBeVisible();
  await expect(page.getByText('Märke A')).toBeVisible();
  await page.getByRole('button', { name: /^Säljare Ett/ }).click();
  await expect(page.getByRole('dialog', { name: 'Säljare' }).getByText(/Bara 2 avgjorda/)).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('tab', { name: 'Kostnader' }).click();
  await expect(page.getByText(/Köpta leads, till och med/)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Ta bort/ })).toHaveCount(0);

  // Ligger kvar efter en omladdning, och är färsk: ingen ny hämtning.
  await page.getByRole('tab', { name: 'Översikt' }).click();
  await expect(page).toHaveURL('/foretag');
  let anrop = 0;
  page.on('request', (r) => r.url().endsWith('/api/crm/synk') && anrop++);
  await page.reload();
  await expect(page.getByText(/^12\s000\skr$/).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(anrop).toBe(0);

  await page.getByRole('button', { name: 'Koppla från hubben' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Ta bort' }).click();
  await expect(page.getByRole('button', { name: 'Koppla', exact: true })).toBeVisible();
  await expect(page.getByText(/^0 affärer/).first()).toBeAttached();
});

test('gamla siffror hämtas om av sig själva, från vilken sida som helst', async ({ page, request }) => {
  const email = await loggaIn(page);
  await page.getByRole('button', { name: 'Koppla', exact: true }).click();
  await expect(page.getByText('Kopplad till hubben')).toBeVisible();
  await request.post(`http://localhost:54999/gammal/${email}`);
  const synk = page.waitForResponse((r) => r.url().endsWith('/api/crm/synk'));
  await page.goto('/');
  const svar = await synk;
  expect(svar.status()).toBe(200);
});

test('handskrivet blir kvar och dubbelräkningen sägs ut', async ({ page }) => {
  await loggaIn(page);
  await page.getByRole('button', { name: 'Lägg till affär' }).click();
  const ark = page.locator('.k-sheet').filter({ hasText: 'Ny affär' });
  await ark.getByLabel('Kund').fill('Egen');
  await ark.getByLabel('Vad').fill('Jobb');
  await ark.getByLabel('Värde (ex moms)').fill('1000');
  await ark.getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(page.getByText(/Inlagt för hand: 1 affär\. Det räknas även efter/)).toBeVisible();
  await page.getByRole('button', { name: 'Koppla', exact: true }).click();
  await expect(page.getByText(/Inlagt för hand: 1 affär\. Det räknas också/)).toBeVisible();
  await expect(page.getByText(/^3 affärer/).first()).toBeAttached();
});

test('ett fel syns vid kopplingen, och rutten kräver inloggning', async ({ page, playwright, baseURL }) => {
  const utloggad = await playwright.request.newContext({ baseURL });
  expect((await utloggad.post('/api/crm/synk', { data: { bolag: randomUUID() } })).status()).toBe(401);
  await utloggad.dispose();

  await loggaIn(page);
  expect((await page.request.post('/api/crm/synk', { data: { bolag: 'x' } })).status()).toBe(400);
  await page.route('**/api/crm/synk', (r) =>
    r.fulfill({ status: 502, json: { error: 'hubben', message: 'Hubben godtog inte nyckeln.' } }),
  );
  await page.getByRole('button', { name: 'Koppla', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Hubben godtog inte nyckeln.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Koppla', exact: true })).toBeEnabled();
});

test('bara lösenordet räcker inte för att nå hubben', async ({ page }) => {
  await loggaIn(page, { kod: false });
  await page.getByRole('button', { name: 'Koppla', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Slå på tvåfaktor under Konto först.' })).toBeVisible();
  const svar = await page.request.post('/api/crm/synk', { data: { bolag: randomUUID() } });
  expect(svar.status()).toBe(403);
});

test('ett annat konto når inte hubben, inte ens med tvåfaktorskod', async ({ page }) => {
  await loggaIn(page, { namn: 'kollega' });
  await page.getByRole('button', { name: 'Koppla', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Ditt konto har inte tillgång till hubben.' })).toBeVisible();
  await expect(page.getByText('Kopplad till hubben')).toHaveCount(0);
});
