import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const DB = 'http://localhost:54999';
async function bild(page, namn) {
  if (!process.env.BILD) return;
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${process.env.BILD}/${namn}.png` });
  await page.mouse.move(200, 500);
  await page.mouse.wheel(0, 620);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${process.env.BILD}/${namn}-2.png` });
}

async function loggaIn(page) {
  const epost = `${randomUUID()}@example.com`;
  await page.goto('/login');
  await page.fill('input[type=email]', epost);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.waitForURL('/');
  return epost;
}

async function laggInAktie(page) {
  await page.goto('/kapital');
  await page.getByRole('button', { name: 'Lägg till första innehavet' }).click();
  await page.getByPlaceholder('Investor B').fill('Testbolaget B');
  await page.getByPlaceholder('120', { exact: true }).fill('10');
  await page.getByPlaceholder('248,50').fill('123,45');
  await page.locator('.k-sheet').getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Testbolaget B/ })).toBeVisible();
}

test('listorna: allt läses in, sorteras, söks och öppnas', async ({ page }) => {
  await loggaIn(page);
  await page.goto('/kapital/tips');
  await page.getByRole('tab', { name: 'Fonder' }).click();
  await expect(page.getByText('60 fonder', { exact: false })).toBeVisible();
  await expect(page.locator('li').first()).toContainText('Global Indexfond');
  await page.getByRole('button', { name: /^Global Indexfond/ }).click();
  await expect(page.getByRole('dialog').getByText(/av 100 poäng/)).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Stäng' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByLabel('Sök').fill('fond 42');
  await expect(page.locator('li button')).toHaveCount(1);

  await page.getByRole('tab', { name: 'Aktier' }).click();
  await expect(page.locator('li').first()).toContainText('Bolag 1');
});

test('köptips: bara andelar skickas, ett påhittat papper stoppas, och köpet går att lägga in', async ({ page }) => {
  await loggaIn(page);
  await laggInAktie(page);
  await page.goto('/kapital/tips');
  await expect(page.getByText(/Listorna inlästa/).first()).toBeVisible();
  const fraga = page.waitForRequest('**/api/kapital/tips');
  await page.getByRole('button', { name: 'Hitta köp' }).click();
  const skickat = (await fraga).postDataJSON();
  expect(skickat.innehav).toEqual([{ namn: 'Testbolaget B', andel: 1, sort: 'aktie', valuta: 'SEK' }]);
  expect(JSON.stringify(skickat)).not.toMatch(/123|1234/);

  await expect(page.getByText('Portföljen lutar tungt mot ett bolag.')).toBeVisible();
  const kort = page.getByRole('button', { name: /Bred, billig/ });
  await expect(kort).toHaveCount(1);
  await kort.click();
  const panel = page.getByRole('dialog');
  // Modellen bad om 60 procent. Taket är appens.
  await expect(panel.getByText(/^Högst (30|5) % av portföljen/)).toBeVisible();
  await expect(panel.getByRole('link', { name: 'example.com' }).first()).toHaveAttribute('href', 'https://example.com/a');
  await panel.getByRole('button', { name: 'Köpt', exact: true }).click();
  await bild(page, 'tips');
  await panel.getByRole('link', { name: 'Lägg in köpet i portföljen' }).click();
  await expect(page.getByRole('heading', { name: 'Nytt innehav' })).toBeVisible();
  await expect(page.getByLabel('Sök fond eller aktie')).not.toHaveValue('');
});

test('facit: ett tips från i somras mäts mot indexfonden', async ({ page, request }) => {
  const epost = await loggaIn(page);
  await request.post(`${DB}/tips/${epost}`);
  await page.goto('/kapital/tips');
  await expect(page.getByText(/Listorna inlästa/).first()).toBeVisible();
  await page.getByRole('tab', { name: 'Facit' }).click();
  // Från 40 till 50 är 25 procent, och indexfonden gick från 80 till 100.
  await expect(page.getByText(/25,0 %/).first()).toBeVisible();
  await bild(page, 'facit');
});

test('lägesbilden: källor som inte finns och datum som varit visas aldrig', async ({ page }) => {
  await loggaIn(page);
  await laggInAktie(page);
  await page.getByRole('tab', { name: 'Omvärlden' }).click();
  await page.getByRole('button', { name: 'Hämta lägesbild' }).click();
  await expect(page.getByText('Räntorna i USA stiger', { exact: false })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Amerikanska räntor över fyra procent')).toBeVisible();
  await expect(page.getByText('Fed lämnar räntebesked')).toBeVisible();
  await expect(page.getByText('Gammal händelse')).toHaveCount(0);
  await expect(page.locator('a[href="https://example.com/a"]').first()).toBeVisible();
  await expect(page.getByText('99', { exact: true })).toHaveCount(0);
  await bild(page, 'lagesbild');
});

test('listor och tips kräver inloggning', async ({ request }) => {
  expect((await request.post('/api/marknad')).status()).toBe(401);
  expect((await request.post('/api/kapital/tips', { data: {} })).status()).toBe(401);
});
