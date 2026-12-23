import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

/* Fondkällorna är låtsade här. Tolkarna testas i test/fonder.test.mjs. */
const ISIN = 'SE0000537680';
const NAMN = 'Swedbank Robur Global Trends A';
const kurs = (k, datum) => ({ isin: ISIN, namn: NAMN, kurs: k, valuta: 'SEK', datum });

test('fond: sök, koppla, få kurs och se sektor och land', async ({ page }) => {
  let skickat;
  let svarar = true;
  await page.route('**/api/fonder/sok**', (r) =>
    r.fulfill({
      json: {
        fel: [],
        traffar: [{ isin: ISIN, namn: NAMN, typ: 'fond', sub: `Fond · ${ISIN}`, kurs: kurs(800, '2026-12-21') }],
      },
    }),
  );
  await page.route('**/api/kurser', (r) =>
    r.fulfill({
      json: {
        kurser: [{ nyckel: `${ISIN}|SEK`, kurs: 900, valuta: 'SEK', datum: '2026-12-22' }],
        saknas: [], fel: [], valutor: null,
      },
    }),
  );
  await page.route('**/api/fonder/innehav', (r) => {
    if (!svarar) return r.abort();
    skickat = r.request().postDataJSON();
    return r.fulfill({
      json: {
        fel: [],
        aktier: {},
        fonder: {
          [ISIN]: {
            namn: NAMN, kalla: 'fi', datum: '2026-09-30',
            sektorer: { IT: 0.6 }, lander: { USA: 1 },
            bolag: [{ isin: 'US0378331005', namn: 'Apple', andel: 0.1 }], fonder: [],
          },
        },
      },
    });
  });

  await page.goto('/login');
  await page.fill('input[type=email]', `${randomUUID()}@example.com`);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.waitForURL('/');
  await page.goto('/kapital');

  // En fond inlagd för hand, med bankens förkortade namn.
  await page.getByRole('button', { name: 'Lägg till första innehavet' }).click();
  const ark = (rubrik) =>
    page.locator('.k-sheet').filter({ has: page.getByRole('heading', { name: rubrik, exact: true }) });
  await ark('Nytt innehav').getByPlaceholder('Investor B').fill('Swedb Rob Glb T');
  await ark('Nytt innehav').locator('select').first().selectOption('fond');
  await ark('Nytt innehav').getByPlaceholder('120', { exact: true }).fill('10');
  await ark('Nytt innehav').getByPlaceholder('248,50').fill('500');
  await ark('Nytt innehav').getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(page.getByText(/satsning på ett bolag/)).toHaveCount(0);

  // Kopplingen söker själv på det namn fonden redan har.
  await page.getByRole('button', { name: 'Koppla Swedb Rob Glb T' }).click();
  await ark('Ändra innehav').getByRole('button', { name: new RegExp(NAMN) }).click();
  await expect(ark('Ändra innehav').getByPlaceholder('271,00')).toHaveValue('800');
  await expect(ark('Ändra innehav').getByPlaceholder('120', { exact: true })).toHaveValue('10');
  await ark('Ändra innehav').getByRole('button', { name: 'Spara', exact: true }).click();

  // Dagens kurs hämtas utan att någon ber om det.
  await expect(page.getByText(/kurs 22 dec/)).toBeVisible();
  await expect(page.getByText(/9\s000\skr/).first()).toBeVisible();

  await page.getByRole('tab', { name: 'Exponering' }).click();
  await expect(page.getByRole('img', { name: /^IT: 5\s400\skr/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /^Okänt: 3\s600\skr/ })).toBeVisible();
  await page.getByRole('button', { name: 'Land', exact: true }).click();
  await expect(page.getByRole('img', { name: /^USA: 9\s000\skr/ })).toBeVisible();
  await page.getByRole('button', { name: 'Bolag', exact: true }).click();
  await expect(page.getByRole('img', { name: /^Apple: 900\skr/ })).toBeVisible();
  await expect(page.getByText(/Finansinspektionen, innehav per 2026-09-30/)).toBeVisible();
  // Bara ISIN lämnar webbläsaren.
  expect(skickat).toEqual({ fonder: [ISIN], aktier: [] });

  // Nästa gång visas det senaste svaret direkt, även när källan är nere och svaret är gammalt.
  svarar = false;
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('jarvis.fonder'));
    localStorage.setItem('jarvis.fonder', JSON.stringify({ ...s, hamtat: 1 }));
  });
  const forsok = page.waitForRequest('**/api/fonder/innehav');
  await page.reload();
  await forsok; // redan när Kapital öppnas, inte först på fliken
  await page.getByRole('tab', { name: 'Exponering' }).click();
  await expect(page.getByRole('img', { name: /^IT: 5\s400\skr/ })).toBeVisible();

  // Vilka fonder man äger ligger inte kvar efter utloggning.
  await page.goto('/konto');
  await page.getByRole('button', { name: 'Logga ut här' }).click();
  await page.waitForURL('**/login');
  expect(await page.evaluate(() => localStorage.getItem('jarvis.fonder'))).toBeNull();
});

test('fondkällorna kräver inloggning', async ({ request }) => {
  expect((await request.get('/api/fonder/sok?q=global')).status()).toBe(401);
  expect((await request.post('/api/fonder/innehav', { data: { fonder: [ISIN] } })).status()).toBe(401);
});
