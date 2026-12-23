import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const vara = (o) => ({
  raw: 'RAD', brand: null, category: 'mejeri', quantity: 1, unit: 'st',
  weightGrams: null, volumeMl: null, discount: null, confidence: 0.95, ...o,
});
const KVITTO = {
  store: 'Testbutiken', purchasedAt: '', total: 100, warnings: [],
  items: [
    vara({ name: 'Mjölk', totalPrice: 20 }),
    vara({ name: 'Ots', totalPrice: 60, confidence: 0.3 }),
    vara({ name: 'Smör', totalPrice: 20 }),
  ],
};

test.beforeEach(async ({ page }) => {
  await page.goto('/login');
  await page.fill('input[type=email]', `${randomUUID()}@example.com`);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.waitForURL('/');
  await page.goto('/kvitton');
  await expect(page.getByText('0 inlästa').first()).toBeAttached();
});
const valjBild = (page) => page.locator('input[type=file]').setInputFiles('public/icon-192.png');
const oppna = async (page) => {
  await page.getByRole('tab', { name: 'Kvitton' }).click();
  await page.getByRole('button', { name: 'Öppna kvitto från Testbutiken' }).click();
};

test('tolkat kvitto: datum krävs, osäker rad rättas, och allt går att ändra efteråt', async ({ page }) => {
  await page.route('**/api/receipt/parse', (r) => r.fulfill({ json: { receipt: KVITTO } }));
  await valjBild(page);
  const spara = page.getByRole('button', { name: /^Spara 100/ });
  // Skälet ska synas utan att man rullar.
  await expect(page.getByText(/Fyll i datum/)).toBeInViewport();
  await expect(spara).toBeDisabled();
  await page.getByLabel('Datum').fill('2026-12-01');

  await expect(page.getByText('Osäker läsning, kontrollera')).toBeVisible();
  await page.getByRole('button', { name: 'Ändra Ots' }).click();
  await page.getByLabel('Vara', { exact: true }).fill('Ost');
  await page.getByLabel('Total vikt, g').fill('500');
  await page.getByRole('button', { name: 'Klar' }).click();
  await expect(page.getByText('Osäker läsning, kontrollera')).toHaveCount(0);
  await expect(page.getByText(/500 g · 120\skr\/kg/)).toBeVisible();
  await spara.click();
  await expect(page.getByText('1 inlästa').first()).toBeAttached();

  // Ändra ett sparat kvitto: bilden syns, en rad stryks, en läggs till.
  await oppna(page);
  await page.getByRole('button', { name: 'Visa bilden' }).click();
  await expect(page.getByAltText('Foto av kvittot')).toBeVisible();
  await page.getByRole('button', { name: 'Ändra Smör' }).click();
  await page.getByRole('button', { name: 'Ta bort varan' }).click();
  await expect(page.getByText(/Skillnad 20,00\skr/)).toBeVisible();
  await page.getByRole('button', { name: 'Lägg till vara' }).click();
  await page.getByLabel('Vara', { exact: true }).fill('Bröd');
  await page.getByLabel('Pris, kr').fill('20');
  await page.getByRole('button', { name: 'Klar' }).click();
  await expect(page.getByText(/Skillnad/)).toHaveCount(0);
  await spara.click();
  await expect(page.locator('.k-sheet').getByText('Ändra kvitto')).toHaveCount(0);

  await page.reload();
  await expect(page.getByText('1 inlästa').first()).toBeAttached();
  await oppna(page);
  for (const namn of ['Mjölk', 'Ost', 'Bröd']) {
    await expect(page.getByRole('button', { name: `Ändra ${namn}` })).toBeVisible();
  }
  await expect(page.getByRole('button', { name: 'Ändra Smör' })).toHaveCount(0);
});

test('går tolkningen inte följer bilden med till ett handskrivet kvitto', async ({ page }) => {
  await page.route('**/api/receipt/parse', (r) =>
    r.fulfill({ status: 503, json: { message: 'Tolkningen är nere.' } }),
  );
  await valjBild(page);
  await expect(page.getByText('Tolkningen är nere.')).toBeVisible();
  await page.getByRole('button', { name: 'Skriv in det för hand, med bilden' }).click();
  await expect(page.getByRole('button', { name: 'Visa bilden' })).toBeVisible();
  await page.getByLabel('Butik').fill('Testbutiken');
  await page.getByLabel('Totalt, kr').fill('1 250,50');
  await page.getByRole('button', { name: /^Spara 1\s251/ }).click();
  await page.getByRole('tab', { name: 'Kvitton' }).click();
  await expect(page.getByText(/0 varor · manuell · bild/)).toBeVisible();
  await expect(page.getByText(/saknas i kategorierna/)).toBeVisible();
});

test('en ändring som inte gick att spara lämnar kvittot som det var', async ({ page }) => {
  await page.route('**/api/receipt/parse', (r) =>
    r.fulfill({ json: { receipt: { ...KVITTO, purchasedAt: '2026-12-01' } } }),
  );
  await valjBild(page);
  await page.getByRole('button', { name: /^Spara 100/ }).click();
  await expect(page.getByText('1 inlästa').first()).toBeAttached();

  await oppna(page);
  await page.getByRole('button', { name: 'Ändra Mjölk' }).click();
  await page.getByRole('button', { name: 'Ta bort varan' }).click();
  await page.route('**/rest/v1/receipt_items**', (r) =>
    r.request().method() === 'POST'
      ? r.fulfill({ status: 400, json: { message: 'databasen nere' } })
      : r.fallback(),
  );
  await page.getByRole('button', { name: /^Spara 100/ }).click();
  await expect(page.getByText(/Inte sparat.*databasen nere/)).toBeVisible();

  await page.reload();
  await expect(page.getByText('1 inlästa').first()).toBeAttached();
  await oppna(page);
  await expect(page.getByRole('button', { name: 'Ändra Mjölk' })).toBeVisible();
});
