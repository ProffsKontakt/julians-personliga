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
  await expect(page.getByText('5 år eller mer')).toBeVisible();
  await page.getByLabel('Senast').fill('8');
  await page.getByLabel('Tidigast').fill('2');
  await expect(page.getByText('2–8 år')).toBeVisible();
  const fraga = page.waitForRequest('**/api/kapital/tips');
  await page.getByRole('button', { name: 'Hitta köp' }).click();
  const skickat = (await fraga).postDataJSON();
  expect(skickat.innehav).toEqual([{ namn: 'Testbolaget B', andel: 1, sort: 'aktie', valuta: 'SEK' }]);
  expect(skickat.val).toEqual({ slag: 'bada', horisont: [2, 8], risk: 'medel' });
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

test('tidsramen dras med fingret: närmaste handtaget följer med, och de går aldrig om varandra', async ({ page }) => {
  await loggaIn(page);
  await page.goto('/kapital/tips');
  const bana = page.locator('.reglage-bana');
  await bana.scrollIntoViewIfNeeded();
  const r = await bana.boundingBox();
  const x = (ar) => r.x + ((ar - 1) / 19) * r.width;
  const y = r.y + r.height / 2;
  const dra = async (fran, till) => {
    await page.mouse.move(x(fran), y);
    await page.mouse.down();
    await page.mouse.move(x((fran + till) / 2), y);
    await page.mouse.move(x(till), y);
    await page.mouse.up();
  };
  const text = page.locator('.pane output');
  await dra(20, 9);
  await expect(text).toHaveText('5–9 år');
  await dra(5, 2);
  await expect(text).toHaveText('2–9 år');
  await dra(2, 15);
  await expect(text).toHaveText('9 år');
  // Handtagen ligger på varandra: riktningen avgör vilket som följer med.
  await dra(9, 12);
  await expect(text).toHaveText('9–12 år');
  await page.mouse.click(x(3), y);
  await expect(text).toHaveText('3–12 år');
  await page.getByLabel('Tidigast').press('ArrowRight');
  await expect(text).toHaveText('4–12 år');
  await bild(page, 'reglage');
});

test('nekar Riksbanken kommer växelkursen från ECB', async ({ page }) => {
  await loggaIn(page);
  const svar = await page.evaluate(async () =>
    (await fetch('/api/kurser', { method: 'POST', body: JSON.stringify({ papper: [], valutor: true }) })).json(),
  );
  expect(svar.fel).toEqual([]);
  expect(svar.valutor).toMatchObject({ kalla: 'ECB', datum: '2026-12-23', kurser: { SEK: 1, USD: 10, EUR: 11 } });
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
