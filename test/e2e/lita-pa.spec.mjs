import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

/* Ett test per fel som hittades i genomlysningen inför version 1. */

const REST = '**/rest/v1/**';
const DATABAS = 'http://localhost:54999';
const nere = (route) => route.fulfill({ status: 400, json: { message: 'databasen nere' } });
const barnere = (metod) => (route) =>
  route.request().method() === metod ? nere(route) : route.fallback();

let adress;
test.beforeEach(async ({ page }) => {
  adress = `${randomUUID()}@example.com`;
  await page.goto('/login');
  await page.fill('input[type=email]', adress);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.waitForURL('/');
});

const spara = (page) => page.getByRole('button', { name: 'Spara', exact: true });
/** Det öppna arket; de stängda ligger kvar i DOM:en utanför skärmen. */
const ark = (page, rubrik) =>
  page.locator('.k-sheet').filter({ has: page.getByRole('heading', { name: rubrik, exact: true }) });

async function nyAffar(page, varde = '100', kostnad = '50') {
  await page.goto('/foretag');
  await expect(page.getByText('0 affärer').first()).toBeAttached();
  await page.getByRole('button', { name: 'Lägg till affär' }).click();
  const form = ark(page, 'Ny affär');
  await form.getByLabel('Kund').fill('Kund A');
  await form.getByLabel('Vad').fill('Jobb');
  await form.getByLabel('Värde (ex moms)').fill(varde);
  await form.getByLabel('Rörlig kostnad').fill(kostnad);
  return form;
}

async function nyttPass(page) {
  await page.goto('/kraft');
  await expect(page.getByText('0 loggade pass').first()).toBeAttached();
  await page.getByRole('button', { name: 'Lägg till övning' }).click();
  await page.getByRole('button', { name: 'Bänkpress' }).click();
  return page.getByLabel('kg', { exact: true });
}

test('mobil: affär går att spara, "120 000" tolkas och nästa formulär är tomt', async ({ page }) => {
  const form = await nyAffar(page, '120 000', '45 000');
  await spara(form).click();
  await expect(page.getByText('1 affärer').first()).toBeAttached();
  await page.getByRole('tab', { name: 'Affärer' }).click();
  await expect(page.getByText(/120\s000\skr/).first()).toBeVisible();

  await page.getByRole('button', { name: 'Lägg till affär' }).click();
  await expect(form.getByLabel('Kund')).toHaveValue('');
  await expect(form.getByLabel('Värde (ex moms)')).toHaveValue('');
});

test('mobil: innehav går att spara och "1 250" blir 1250', async ({ page }) => {
  await page.goto('/kapital');
  await page.getByRole('button', { name: 'Lägg till första innehavet' }).click();
  const form = ark(page, 'Nytt innehav');
  await form.getByPlaceholder('Investor B').fill('Fond X');
  await form.getByPlaceholder('120', { exact: true }).fill('1 250');
  await form.getByPlaceholder('248,50').fill('100,50');
  await spara(form).click();
  await expect(page.getByText('1250 × 100,5 SEK')).toBeVisible();
});

test('mobil: bolag och fast kostnad går att spara', async ({ page }) => {
  await page.goto('/foretag');
  await page.getByRole('button', { name: 'Nytt bolag' }).click();
  await ark(page, 'Nytt bolag').getByLabel('Namn', { exact: true }).fill('Andra bolaget');
  await page.getByRole('button', { name: 'Skapa', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Andra bolaget' })).toBeVisible();

  const form = await nyAffar(page);
  await spara(form).click();
  await page.getByRole('tab', { name: 'Kostnader' }).click();
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  const kostnad = ark(page, 'Fast kostnad');
  await kostnad.getByLabel('Belopp per månad').fill('12 500');
  await spara(kostnad).click();
  await expect(page.getByText(/12\s500\skr/).first()).toBeVisible();
});

test('ett tal som inte går att tolka säger varför Spara är avstängd', async ({ page }) => {
  const form = await nyAffar(page, '1.250');
  await expect(spara(form)).toBeDisabled();
  await expect(form.getByText(/går inte att tolka/)).toBeVisible();
});

test('en förlustaffär går att spara', async ({ page }) => {
  const form = await nyAffar(page, '100', '150');
  await spara(form).click();
  await expect(page.getByText('1 affärer').first()).toBeAttached();
});

test('misslyckad affär behåller formuläret och visar felet', async ({ page }) => {
  const form = await nyAffar(page);
  await page.route(REST, barnere('POST'));
  await spara(form).click();
  await expect(form.getByRole('alert')).toContainText('databasen nere');
  await expect(form.getByLabel('Kund')).toHaveValue('Kund A');

  await page.unroute(REST);
  await spara(form).click();
  await expect(page.getByText('1 affärer').first()).toBeAttached();
});

test('"82,5" kg förblir 82,5 hela vägen till historiken', async ({ page }) => {
  const kg = await nyttPass(page);
  await kg.fill('');
  await kg.pressSequentially('82,5');
  await kg.blur();
  await expect(kg).toHaveValue('82,5');
  await page.getByRole('button', { name: 'Spara passet' }).click();
  await expect(page.getByText('Passet sparat.')).toBeVisible();
  await page.getByRole('tab', { name: 'Historik' }).click();
  await expect(page.getByText('82,5×8')).toBeVisible();
});

test('passet överlever flikbyte, sidbyte och omladdning', async ({ page }) => {
  const kg = await nyttPass(page);
  await kg.fill('80');
  await page.getByRole('tab', { name: 'Historik' }).click();
  await page.getByRole('tab', { name: 'Logga' }).click();
  await expect(kg).toHaveValue('80');
  await page.getByRole('link', { name: 'Hem' }).last().click();
  await page.waitForURL('/');
  await page.goto('/kraft');
  await expect(kg).toHaveValue('80');
});

test('misslyckat pass ligger kvar och påstår inte att det sparats', async ({ page }) => {
  const kg = await nyttPass(page);
  await kg.fill('80');
  await page.route(REST, barnere('POST'));
  await page.getByRole('button', { name: 'Spara passet' }).click();
  await expect(page.getByText(/Inte sparat.*databasen nere/)).toBeVisible();
  await expect(page.getByText('Passet sparat.')).toHaveCount(0);
  await expect(kg).toHaveValue('80');

  await page.unroute(REST);
  await page.getByRole('button', { name: 'Spara passet' }).click();
  await expect(page.getByText('Passet sparat.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Tomt pass')).toBeVisible();
});

test('läsfel visas som fel, inte som en tom app, och skriver ingenting', async ({ page }) => {
  const skrivningar = [];
  page.on('request', (r) => {
    if (r.url().includes('/rest/v1/') && r.method() === 'POST') skrivningar.push(r.url());
  });
  await page.request.post(`${DATABAS}/nere/${adress}`);
  await page.goto('/foretag');
  await expect(page.getByText(/gick inte att hämta/)).toBeVisible();
  await expect(page.getByText(/Inga affärer|0 affärer/)).toHaveCount(0);
  expect(skrivningar).toEqual([]);

  await page.request.post(`${DATABAS}/uppe/${adress}`);
  await page.getByRole('button', { name: 'Hämta igen' }).click();
  await expect(page.getByText(/Inga affärer i Testbolaget/)).toBeVisible();
});

test('radering frågar först, och ett misslyckande syns', async ({ page }) => {
  const form = await nyAffar(page);
  await spara(form).click();
  await page.getByRole('tab', { name: 'Affärer' }).click();
  const korg = page.getByRole('button', { name: 'Ta bort Jobb' });
  const ruta = page.getByRole('dialog', { name: 'Ta bort Jobb' });

  await korg.click();
  await ruta.getByRole('button', { name: 'Avbryt' }).click();
  await expect(korg).toBeVisible();

  await page.route(REST, barnere('DELETE'));
  await korg.click();
  await ruta.getByRole('button', { name: 'Ta bort' }).click();
  await expect(ruta).toContainText('Inget togs bort. Kunde inte ta bort affären: databasen nere');

  await page.unroute(REST);
  await ruta.getByRole('button', { name: 'Ta bort' }).click();
  await expect(page.getByText('0 affärer').first()).toBeAttached();
});

test('ett tolkat kvitto ligger kvar när det inte gick att spara', async ({ page }) => {
  await page.route('**/api/receipt/parse', (r) =>
    r.fulfill({
      json: {
        receipt: {
          store: 'Testbutiken', purchasedAt: '2026-12-01', total: 25, warnings: [],
          items: [{ raw: 'MJÖLK', name: 'Mjölk', brand: null, category: 'mejeri', quantity: 1, unit: 'st',
            weightGrams: null, volumeMl: 1000, totalPrice: 25, discount: null, confidence: 0.9 }],
        },
      },
    }),
  );
  await page.goto('/kvitton');
  await expect(page.getByText('0 inlästa').first()).toBeAttached();
  await page.route(REST, barnere('POST'));
  await page.locator('input[type=file]').setInputFiles('public/icon-192.png');
  const knapp = page.getByRole('button', { name: /^Spara 25/ });
  await knapp.click();
  await expect(page.getByText(/Inte sparat.*databasen nere/)).toBeVisible();
  await expect(page.getByText('Mjölk')).toBeVisible();

  await page.unroute(REST);
  await knapp.click();
  await expect(page.getByText('1 inlästa').first()).toBeAttached();
});
