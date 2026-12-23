import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const ISIN = 'US0378331005';
const ark = (page, rubrik) =>
  page.locator('.k-sheet').filter({ has: page.getByRole('heading', { name: rubrik, exact: true }) });

async function loggaIn(page) {
  await page.goto('/login');
  await page.fill('input[type=email]', `${randomUUID()}@example.com`);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.waitForURL('/');
  await page.goto('/kapital');
}

/** En aktie för 1 000 kr, utan kurs. */
async function laggInAktie(page) {
  await page.getByRole('button', { name: 'Lägg till första innehavet' }).click();
  const a = ark(page, 'Nytt innehav');
  await a.getByPlaceholder('Investor B').fill('Testbolaget B');
  await a.getByPlaceholder('120', { exact: true }).fill('10');
  await a.getByPlaceholder('248,50').fill('100');
  await a.getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(page.getByText('Testbolaget B').first()).toBeVisible();
}

test('utländsk aktie: valuta och kurs fylls i, och värdet räknas om med Riksbankens kurs', async ({ page }) => {
  const fragor = [];
  await page.route('**/api/fonder/sok**', (r) =>
    r.fulfill({ json: { fel: [], traffar: [{ isin: ISIN, namn: 'Apple', typ: 'aktie', sub: 'Aktie · USA' }] } }),
  );
  await page.route('**/api/borsdata/bolag**', (r) => r.fulfill({ json: { bolag: [] } }));
  await page.route('**/api/kurser', (r) => {
    const f = r.request().postDataJSON();
    fragor.push(f);
    return r.fulfill({
      json: {
        kurser: f.papper.map((p) => ({ nyckel: p.nyckel, kurs: f.valutor ? 340 : 330, valuta: 'USD', datum: '2026-12-23' })),
        saknas: [], fel: [],
        valutor: f.valutor ? { datum: '2027-01-02', kurser: { SEK: 1, USD: 10, EUR: 11, NOK: 1, DKK: 1.5 } } : null,
      },
    });
  });
  await loggaIn(page);
  await page.getByRole('button', { name: 'Lägg till första innehavet' }).click();
  const a = ark(page, 'Nytt innehav');
  await a.getByPlaceholder(/Global Trends/).fill('apple');
  await a.getByRole('button', { name: /^Apple/ }).click();
  await expect(a.getByPlaceholder('271,00')).toHaveValue('330');
  await expect(a.locator('select').nth(1)).toHaveValue('USD');
  await a.getByPlaceholder('120', { exact: true }).fill('10');
  await a.getByPlaceholder('248,50').fill('300');
  await a.getByRole('button', { name: 'Spara', exact: true }).click();

  // 10 × 340 dollar à 10 kronor.
  await expect(page.getByText(/34\s000\skr/).first()).toBeVisible();
  await expect(page.getByText(/Riksbankens kurser 2027-01-02/)).toBeVisible();
  expect(fragor.at(-1)).toEqual({
    papper: [{ nyckel: `${ISIN}|USD`, isin: ISIN, valuta: 'USD' }], valutor: true,
  });
});

test('insättning: lägg in, ändra och ta bort', async ({ page }) => {
  await loggaIn(page);
  await laggInAktie(page);
  // Fyra flikar ska rymmas på den smalaste telefonen.
  const bredd = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.getByRole('tablist').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await page.setViewportSize(bredd);
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  const a = ark(page, 'Ny insättning eller uttag');
  await expect(a.getByRole('button', { name: 'Spara' })).toBeDisabled();
  await a.getByLabel('Belopp, kr').fill('5 000');

  await page.route('**/rest/v1/cashflows**', (r) =>
    r.request().method() === 'POST' ? r.fulfill({ status: 400, json: { message: 'databasen nere' } }) : r.fallback(),
  );
  await a.getByRole('button', { name: 'Spara' }).click();
  await expect(a.getByText(/Inte sparat.*databasen nere/)).toBeVisible();
  await expect(a.getByLabel('Belopp, kr')).toHaveValue('5 000');
  await page.unroute('**/rest/v1/cashflows**');
  await a.getByRole('button', { name: 'Spara' }).click();

  const rad = page.getByRole('listitem').filter({ hasText: 'Insättning' });
  await expect(rad.getByRole('button', { name: /5\s000\skr/ })).toBeVisible();
  await rad.getByRole('button', { name: /^Insättning/ }).click();
  await ark(page, 'Ändra insättning').getByLabel('Belopp, kr').fill('6000');
  await ark(page, 'Ändra insättning').getByRole('button', { name: 'Spara' }).click();
  await expect(rad).toHaveCount(1);
  await expect(rad.getByRole('button', { name: /6\s000\skr/ })).toBeVisible();

  await rad.getByRole('button', { name: /^Ta bort insättning/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ta bort', exact: true }).click();
  await expect(rad).toHaveCount(0);
});

test('lägesbilden ligger kvar, och en bruten anslutning går att följa upp', async ({ page }) => {
  let sparad = [];
  let skickat;
  await page.route('**/rest/v1/omvarldsbilder**', (r) => r.fulfill({ json: sparad }));
  await page.route('**/api/kapital/brief', (r) => {
    skickat = r.request().postDataJSON();
    return r.abort();
  });
  await loggaIn(page);
  await laggInAktie(page);
  await page.getByRole('tab', { name: 'Omvärlden' }).click();
  await page.getByRole('button', { name: 'Hämta lägesbild' }).click();
  await expect(page.getByText(/Anslutningen bröts/)).toBeVisible();
  expect(skickat.holdings[0].share).toBe(1);
  expect(JSON.stringify(skickat)).not.toContain('1000');

  sparad = [{
    user_id: 'x', text: '## Läget\nLugnt på börsen.', avkortad: true, skapad: '2026-12-23T10:00:00Z',
    kallor: [{ titel: 'En källa', url: 'https://example.com/a' }],
  }];
  await page.getByRole('button', { name: 'Titta efter' }).click();
  await expect(page.getByText('Lugnt på börsen.')).toBeVisible();
  await expect(page.getByText(/tog slut innan det var klart/)).toBeVisible();
  await expect(page.getByRole('link', { name: /En källa/ })).toHaveAttribute('href', 'https://example.com/a');

  // Ett fel efter att svaret börjat skickas ligger i kroppen, inte i statuskoden.
  await page.unroute('**/api/kapital/brief');
  await page.route('**/api/kapital/brief', (r) =>
    r.fulfill({ contentType: 'application/json', body: '  {"error":"rate_limit","message":"För många anrop."}' }),
  );
  await page.getByRole('button', { name: 'Hämta en ny' }).click();
  await expect(page.getByText('För många anrop.')).toBeVisible();
  await expect(page.getByText('Lugnt på börsen.')).toBeVisible();
});

test('kurser och lägesbild kräver inloggning', async ({ request }) => {
  expect((await request.post('/api/kurser', { data: { papper: [] } })).status()).toBe(401);
  expect((await request.post('/api/kapital/brief', { data: {} })).status()).toBe(401);
});
