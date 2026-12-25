import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

async function bild(page, namn) {
  if (!process.env.BILD) return;
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${process.env.BILD}/${namn}.png` });
}

async function loggaIn(page) {
  await page.goto('/login');
  await page.fill('input[type=email]', `${randomUUID()}@example.com`);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.waitForURL('/');
}

test('ett papper: sök, kurva, siffror mot gruppen och det som hänt', async ({ page }) => {
  await loggaIn(page);
  // Listorna måste vara inlästa för att det ska finnas en grupp.
  await page.goto('/kapital/tips');
  await expect(page.getByText(/Listorna inlästa/).first()).toBeVisible();
  await page.goto('/kapital/analys');
  await page.getByLabel('Sök').fill('bolag 1');
  await page.getByRole('link', { name: /^Bolag 1 \(BOL1\)/ }).click();
  await expect(page.getByRole('heading', { name: 'Bolag 1', level: 1 }).first()).toBeAttached();
  await expect(page.getByText('OMXS30', { exact: false }).first()).toBeVisible();
  await bild(page, 'oversikt');
  await page.getByRole('button', { name: '5 år' }).click();
  await expect(page.getByRole('img', { name: /^Utveckling från/ })).toBeVisible();
  await expect(page.getByText(/av 100 poäng/)).toBeVisible();

  await page.getByRole('tab', { name: 'Siffror' }).click();
  await expect(page.getByRole('row', { name: /^P\/E 10,0 24,0/ })).toBeVisible();
  await bild(page, 'siffror');

  await page.getByRole('tab', { name: 'Bolaget' }).click();
  await expect(page.getByText('Omsättningen ökade i Q3.')).toBeVisible();
  await expect(page.getByText('Q1 2026')).toHaveCount(0);
  await page.getByRole('button', { name: 'Visa 1 äldre' }).click();
  await expect(page.getByText('Q1 2026')).toBeVisible();
  await expect(page.getByText('Bolag 1 vinner stor order')).toBeVisible();
  await bild(page, 'bolaget');
});

test('en källa som inte svarar syns, och en fond leder vidare till bolaget', async ({ page }) => {
  await loggaIn(page);
  await page.goto('/kapital/analys/aktie/5001');
  await expect(page.getByText(/Källan svarade inte om nyckeltal och rapporter/)).toBeVisible();
  await page.goto('/kapital/analys/etf/7000');
  await expect(page.getByText(/2 gånger, räknat per dag/)).toBeVisible();
  await page.getByRole('tab', { name: 'Innehåll' }).click();
  await page.getByRole('link', { name: /^Bolag 1/ }).click();
  await expect(page).toHaveURL(/\/kapital\/analys\/aktie\/5000$/);
  await page.goto('/kapital/analys/aktie/x');
  await expect(page.getByRole('alert').filter({ hasText: 'Pappret finns inte.' })).toBeVisible();
});

test('frågan: andelar skickas, svaret sparas och går att följa upp', async ({ page }) => {
  await loggaIn(page);
  await page.goto('/kapital');
  await page.getByRole('button', { name: 'Lägg till första innehavet' }).click();
  await page.getByPlaceholder('Investor B').fill('Bolag 1');
  await page.getByPlaceholder('120', { exact: true }).fill('77');
  await page.getByPlaceholder('248,50').fill('123,45');
  await page.locator('.k-sheet').getByRole('button', { name: 'Spara', exact: true }).click();
  await page.getByRole('button', { name: /^Bolag 1/ }).click();
  await page.locator('.k-sheet').getByRole('link', { name: 'Analysera och fråga' }).click();
  // Utan ISIN söks namnet fram, och den som äger väljer själv.
  await page.getByRole('link', { name: /^Bolag 1 \(BOL1\)/ }).click();
  await expect(page.getByText('Du äger redan')).toBeVisible();

  await page.getByRole('button', { name: /^Är det här en bra investering/ }).click();
  const skickat = page.waitForRequest('**/api/analys/fraga');
  await page.getByRole('button', { name: 'Är det här en bra investering för mig?' }).click();
  const kropp = (await skickat).postDataJSON();
  expect(kropp.agd.direkt).toBe(1);
  expect(JSON.stringify(kropp)).not.toMatch(/9505|123,45|123\.45|"77"/);

  const svar = page.locator('.pane').filter({ hasText: 'Vinsten räcker inte till' });
  await expect(svar.getByText('Vänta', { exact: true })).toBeVisible();
  await expect(svar.getByText('<b>Ingen kod</b> körs')).toBeVisible();
  await expect(svar.getByRole('link', { name: 'example.com' })).toHaveAttribute('href', 'https://example.com/a');
  await expect(page.getByText('Jag söker efter mer')).toHaveCount(0);
  await expect(page.getByText('BEDÖMNING')).toHaveCount(0);
  await bild(page, 'svar');

  await page.getByLabel('Din fråga').fill('Och skulden?');
  await page.getByRole('button', { name: 'Fråga', exact: true }).click();
  await expect(page.getByText('Tidigare frågor: 1')).toBeVisible();

  await page.goto('/kapital/analys');
  await expect(page.getByText('Senast frågat om')).toBeVisible();
  await page.getByRole('link', { name: /^Bolag 1/ }).click();
  await expect(page.getByText('Din senaste bedömning: Vänta')).toBeVisible();
  await page.getByRole('tab', { name: 'Fråga' }).click();
  await page.getByRole('button', { name: 'Ta bort frågan Och skulden?' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ta bort' }).click();
  await expect(page.getByRole('heading', { name: 'Och skulden?' })).toHaveCount(0);
});

test('en följdfråga hamnar under svaret den gäller, och modellen får veta vilket', async ({ page, request }) => {
  await loggaIn(page);
  await page.goto('/kapital/analys/aktie/5000');
  await page.getByRole('tab', { name: 'Fråga' }).click();
  await page.getByRole('button', { name: 'Är det här en bra investering för mig?' }).click();
  const kort = page.locator('.pane').filter({ has: page.getByRole('heading', { name: 'Är det här en bra investering för mig?' }) });
  await expect(kort.getByRole('button', { name: 'Varför vände marginalen?' })).toBeVisible();
  await kort.getByRole('region', { name: 'Fråga vidare' }).scrollIntoViewIfNeeded();
  await bild(page, 'analys-foljd');

  await page.getByLabel('Din fråga').fill('Något helt annat');
  await page.getByRole('button', { name: 'Fråga', exact: true }).click();
  const nytt = page.locator('.pane').filter({ has: page.getByRole('heading', { name: 'Något helt annat' }) });
  await expect(nytt.getByText('Tidigare frågor: 1')).toBeVisible();
  await expect(nytt.getByRole('region', { name: 'Fråga vidare' })).toBeVisible();

  // Följ upp det äldre svaret, inte det senaste.
  const unik = `Varför vänta ${randomUUID()}`;
  await kort.getByRole('button', { name: 'Fråga vidare' }).click();
  await kort.getByLabel('Skriv en följdfråga').fill(unik);
  await kort.getByRole('button', { name: 'Skicka' }).click();
  await expect(kort.getByRole('heading', { name: unik })).toBeVisible();
  await expect(kort.getByText('Tidigare frågor: 2')).toBeVisible();
  const { messages } = await (await request.get(`http://localhost:54999/jarvis/${encodeURIComponent(unik)}`)).json();
  expect(messages.at(-1).content).toContain(`Följdfråga på ditt förra svar: ${unik}`);
  expect(messages.at(-2).content).toMatch(/^BEDÖMNING: Vänta/);
  expect(messages.at(-3).content).toBe('Är det här en bra investering för mig?');
  await bild(page, 'analys-trad');

  // Tråden håller ihop efter en omladdning.
  await page.reload();
  await page.getByRole('tab', { name: 'Fråga' }).click();
  await expect(kort.getByRole('heading', { name: unik })).toBeVisible();
  await expect(kort.getByRole('region', { name: 'Fråga vidare' }).getByRole('listitem')).toHaveCount(4);
  await expect(nytt.getByRole('heading', { name: unik })).toHaveCount(0);
});

test('svaret blir klart även om sidan lämnas medan det skrivs', async ({ page }) => {
  await loggaIn(page);
  await page.goto('/kapital/analys/aktie/5000');
  await page.getByRole('tab', { name: 'Fråga' }).click();
  await page.getByLabel('Din fråga').fill('Svara långsamt, tack');
  await page.getByRole('button', { name: 'Fråga', exact: true }).click();
  await expect(page.getByText('Söker på webben…')).toBeVisible();
  await page.goto('/kapital/analys/aktie/5000');
  await expect(page.getByText('Svaret skrivs…')).toBeVisible();
  await page.getByRole('tab', { name: 'Fråga' }).click();
  await expect(page.getByRole('heading', { name: 'Svara långsamt, tack' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Vinsten räcker inte till')).toBeVisible();
});

test('utan inloggning svarar ingenting', async ({ request }) => {
  for (const vag of ['/api/analys/sok?q=bolag', '/api/analys/aktie/5000', '/api/analys/aktie/5000/kurva?tid=1a']) {
    expect((await request.get(vag)).status()).toBe(401);
  }
  expect((await request.post('/api/analys/fraga', { data: {} })).status()).toBe(401);
});
