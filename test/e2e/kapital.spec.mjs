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
  await page.route('**/api/fonder/innehav', (r) => r.fulfill({ json: { fonder: {}, aktier: { [ISIN]: null }, fel: [] } }));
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
  // Fem flikar ska rymmas på den smalaste telefonen, även med ett brett reservtypsnitt.
  const bredd = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.getByRole('tablist').evaluate((e) => {
    e.style.fontFamily = 'DejaVu Sans';
    return e.scrollWidth <= e.clientWidth;
  })).toBe(true);
  await page.setViewportSize(bredd);
  await page.getByRole('tab', { name: 'Konton' }).click();
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  const a = ark(page, 'Ny insättning');
  const sparaKnapp = a.getByRole('button', { name: 'Spara', exact: true });
  await expect(sparaKnapp).toBeDisabled();
  await a.getByLabel('Belopp, kr').fill('5 000');
  // Utan konton skapas det första här, utan att det ifyllda försvinner.
  await a.getByLabel('Bankens namn').fill('Testbanken');
  await a.getByLabel('Kontots namn').fill('Mitt ISK');
  await expect(sparaKnapp).toBeDisabled();
  await a.getByRole('button', { name: 'Skapa konto' }).click();
  await expect(a.getByLabel('Konto', { exact: true }).locator('option:checked')).toHaveText('Testbanken · Mitt ISK');
  await expect(a.getByLabel('Belopp, kr')).toHaveValue('5 000');

  await page.route('**/rest/v1/cashflows**', (r) =>
    r.request().method() === 'POST' ? r.fulfill({ status: 400, json: { message: 'databasen nere' } }) : r.fallback(),
  );
  await sparaKnapp.click();
  await expect(a.getByText(/Inte sparat.*databasen nere/)).toBeVisible();
  await expect(a.getByLabel('Belopp, kr')).toHaveValue('5 000');
  await page.unroute('**/rest/v1/cashflows**');
  await sparaKnapp.click();

  const rad = page.getByRole('listitem').filter({ hasText: /^Insättning/ });
  await expect(rad.getByRole('button', { name: /Testbanken · Mitt ISK.*5\s000\skr/ })).toBeVisible();
  await rad.getByRole('button', { name: /^Insättning/ }).click();
  await ark(page, 'Ändra insättning').getByLabel('Belopp, kr').fill('6000');
  await ark(page, 'Ändra insättning').getByRole('button', { name: 'Spara' }).click();
  await expect(rad).toHaveCount(1);
  await expect(rad.getByRole('button', { name: /6\s000\skr/ })).toBeVisible();

  await rad.getByRole('button', { name: /^Ta bort insättning/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ta bort', exact: true }).click();
  await expect(rad).toHaveCount(0);
});

test('banker och konton: koppla innehav, flytta pengar, och ta bort utan att något annat försvinner', async ({ page }) => {
  await loggaIn(page);
  await laggInAktie(page);
  await page.getByRole('tab', { name: 'Konton' }).click();
  await page.getByRole('button', { name: 'Lägg till första banken' }).click();
  await ark(page, 'Ny bank').getByLabel('Bankens namn').fill('Testbanken');
  await ark(page, 'Ny bank').getByRole('button', { name: 'Spara bank' }).click();
  for (const [namn, typ] of [['Mitt ISK', 'ISK'], ['Pensionen', 'PENSION']]) {
    await page.getByRole('button', { name: 'Nytt konto hos Testbanken' }).click();
    const a = ark(page, 'Nytt konto');
    await a.getByLabel('Kontotyp').selectOption(typ);
    await a.getByLabel('Kontots namn').fill(namn);
    await a.getByRole('button', { name: 'Skapa konto' }).click();
    await expect(page.getByRole('button', { name: new RegExp(`^${namn}`) })).toBeVisible();
  }
  // Samma namn igen stoppas innan databasen gör det.
  await page.getByRole('button', { name: 'Nytt konto hos Testbanken' }).click();
  await ark(page, 'Nytt konto').getByLabel('Kontots namn').fill('mitt isk');
  await expect(ark(page, 'Nytt konto').getByText(/redan ett konto/)).toBeVisible();
  await ark(page, 'Nytt konto').getByRole('button', { name: 'Avbryt' }).click();

  await page.getByLabel(/^Testbolaget B/).selectOption({ label: 'Testbanken · Mitt ISK' });
  const isk = page.getByRole('button', { name: /^Mitt ISK/ });
  await expect(isk).toContainText('1 innehav');
  await expect(isk).toContainText(/1\s000\skr/);
  await expect(page.getByText('Innehav utan konto')).toHaveCount(0);

  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await ark(page, 'Ny insättning').getByLabel('Typ').selectOption('overforing');
  const a = ark(page, 'Ny överföring');
  await a.getByLabel('Belopp, kr').fill('400');
  await a.getByLabel('Från konto').selectOption({ label: 'Testbanken · Mitt ISK' });
  await a.getByLabel('Till konto').selectOption({ label: 'Testbanken · Mitt ISK' });
  await expect(a.getByText('Välj två olika konton.')).toBeVisible();
  await a.getByLabel('Till konto').selectOption({ label: 'Testbanken · Pensionen' });
  await a.getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Pensionen/ })).toContainText(/insatt netto 400\skr/);
  await expect(isk).toContainText(/insatt netto [−-]400\skr/);
  if (process.env.BILD) await page.screenshot({ path: `${process.env.BILD}/konton.png`, fullPage: true });

  await page.getByRole('tab', { name: 'Exponering' }).click();
  await page.getByRole('button', { name: 'Bank', exact: true }).click();
  await expect(page.getByText('Testbanken', { exact: true })).toBeVisible();

  await page.getByRole('tab', { name: 'Konton' }).click();
  await page.getByRole('button', { name: 'Ta bort banken Testbanken' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ta bort', exact: true }).click();
  await expect(page.getByText('Inga banker än')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Överföring.*inget konto valt/ })).toBeVisible();
  await page.getByRole('tab', { name: 'Portfölj' }).click();
  await expect(page.getByRole('button', { name: /^Testbolaget B/ })).toBeVisible();
});

test('cash: lägg in på ett sparkonto, se totalen och andelen, och ta bort den igen', async ({ page }) => {
  await loggaIn(page);
  await laggInAktie(page);
  await page.getByRole('button', { name: /^Har du cash på ett konto/ }).click();
  await page.getByRole('button', { name: 'Lägg till första banken' }).click();
  await ark(page, 'Ny bank').getByLabel('Bankens namn').fill('Testbanken');
  await ark(page, 'Ny bank').getByRole('button', { name: 'Spara bank' }).click();
  await page.getByRole('button', { name: 'Nytt konto hos Testbanken' }).click();
  const nytt = ark(page, 'Nytt konto');
  await nytt.getByLabel('Kontotyp').selectOption({ label: 'Spar- eller bankkonto' });
  await nytt.getByLabel('Kontots namn').fill('Buffert');
  await expect(nytt.getByLabel('Gäller per')).toHaveCount(0);
  await expect(nytt.getByText('Cashen räknas ut av det du satt in, tagit ut, köpt och sålt.')).toBeVisible();
  await nytt.getByRole('button', { name: 'Det finns redan pengar där' }).click();
  await nytt.getByLabel('Cash enligt banken').fill('3.000');
  await expect(nytt.getByText(/går inte att läsa/)).toBeVisible();
  await nytt.getByLabel('Cash enligt banken').fill('3 000');
  if (process.env.BILD) await page.screenshot({ path: `${process.env.BILD}/cash-ark.png` });
  await nytt.getByRole('button', { name: 'Skapa konto' }).click();
  const rad = page.getByRole('button', { name: /^Buffert/ });
  await expect(rad).toContainText(/cash 3\s000\skr per \d{4}-\d\d-\d\d/);
  if (process.env.BILD) await page.screenshot({ path: `${process.env.BILD}/cash-konton.png` });

  await page.getByRole('tab', { name: 'Portfölj' }).click();
  await expect(page.getByText(/^4\s000\skr$/)).toBeVisible();
  await expect(page.getByText(/Varav cash 3\s000\skr/)).toBeVisible();
  if (process.env.BILD) await page.screenshot({ path: `${process.env.BILD}/cash-portfolj.png` });
  await page.getByRole('tab', { name: 'Exponering' }).click();
  await expect(page.getByText('Din cash ingår inte här.')).toBeVisible();
  await page.getByRole('button', { name: 'Tillgångsslag' }).click();
  await expect(page.getByText('75,0 %')).toBeVisible();
  await page.goto('/');
  await expect(page.getByText(/1 innehav · cash 3\s000\skr/)).toBeVisible();

  // Rättningen går att ta bort. Då räknas cashen ut, och här är inget insatt.
  await page.goto('/kapital');
  await page.getByRole('tab', { name: 'Konton' }).click();
  await rad.click();
  const andra = ark(page, 'Ändra konto');
  await expect(andra.getByText(/Cash 3\s000\skr, räknat från 3\s000\skr som skrevs in/)).toBeVisible();
  await andra.getByRole('button', { name: 'Räkna ut den i stället' }).click();
  await expect(andra.getByText(/tas det inskrivna beloppet bort/)).toBeVisible();
  await andra.getByRole('button', { name: 'Spara konto' }).click();
  await expect(rad).toContainText(/cash 0\skr/);
  await expect(rad).not.toContainText('per 20');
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
  await expect(page.getByText(/En del hann inte bli klar/)).toBeVisible();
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
