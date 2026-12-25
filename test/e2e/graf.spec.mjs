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
const forklaring = (page) => page.getByTestId('forklaring');

test('grafen: verktyg, upplösning och utseende, och valen finns kvar', async ({ page }) => {
  const fel = [];
  page.on('pageerror', (e) => fel.push(e.message));
  page.on('console', (m) => /Content Security Policy/.test(m.text()) && fel.push(m.text()));
  await loggaIn(page);
  await page.goto('/kapital/analys/aktie/5000');
  await page.getByRole('link', { name: 'Öppna grafen med verktyg' }).click();
  await expect(forklaring(page)).toContainText('Glidande snitt 50');
  await expect(page.locator('canvas').nth(1)).toBeVisible();

  await page.getByRole('button', { name: /^Verktyg/ }).click();
  await page.getByRole('button', { name: 'Mall: Fart' }).click();
  await page.getByRole('button', { name: /^Bollingerband/ }).click();
  await page.getByLabel('Snabb').fill('8');
  await page.getByRole('button', { name: 'Stäng', exact: true }).click();
  await expect(forklaring(page)).toContainText('MACD 8, 26, 9');
  await expect(forklaring(page)).toContainText('Bollingerband 20, 2');
  await expect(forklaring(page)).not.toContainText('saknas');

  for (const utseende of ['heikin', 'linje', 'yta']) await page.getByLabel('Utseende').selectOption(utseende);
  await page.getByRole('button', { name: 'Log', exact: true }).click();
  await page.getByRole('button', { name: 'Vecka', exact: true }).click();
  await expect(page.locator('[aria-busy=true]')).toHaveCount(0);
  await bild(page, 'graf');

  await page.reload();
  await expect(forklaring(page)).toContainText('MACD 8, 26, 9');
  await expect(page.getByLabel('Utseende')).toHaveValue('yta');
  expect(fel).toEqual([]);
});

test('jämförelsen döljer verktygen på kursen, och ett streck ligger kvar', async ({ page }) => {
  await loggaIn(page);
  await page.goto('/kapital/graf/aktie/5000');
  await expect(forklaring(page)).toBeVisible();
  await page.getByRole('button', { name: 'Trendlinje' }).click();
  const yta = page.getByRole('img', { name: /^Bolag 1, 700 staplar/ });
  await yta.click({ position: { x: 60, y: 200 } });
  await yta.click({ position: { x: 220, y: 90 } });
  await expect(page.getByRole('button', { name: 'Ångra streck' })).toBeVisible();
  await bild(page, 'graf-streck');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Ångra streck' })).toBeVisible();
  await page.getByRole('button', { name: 'Rensa' }).click();
  await expect(page.getByRole('button', { name: 'Ångra streck' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Jämför', exact: true }).click();
  await page.getByLabel('Sök').fill('bitcoin');
  await page.getByRole('button', { name: /^Bitcoin \(BTC\)/ }).click();
  await expect(forklaring(page)).toContainText('Bitcoin');
  await expect(forklaring(page)).not.toContainText('Glidande snitt');
  await page.getByRole('button', { name: 'Jämför', exact: true }).click();
  await page.getByRole('button', { name: /^Sluta jämföra/ }).click();
  await expect(forklaring(page)).toContainText('Glidande snitt');
});

test('köp- och säljfönster: det bästa väljs på urvalet och mäts på provet', async ({ page }) => {
  await loggaIn(page);
  await page.goto('/kapital/graf/aktie/5000');
  await page.getByRole('button', { name: 'Prova alla fönster' }).click();
  await expect(page.getByText(/^Bara 5 affärer i provet/)).toBeVisible();
  await expect(page.getByText(/plats \d+ av \d+/)).toBeVisible();
  await page.getByRole('button', { name: /^K 20, S 10:/ }).click();
  await expect(page.getByText('K 20, S 10', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Provet' }).click();
  await bild(page, 'graf-fonster');
  // En ny avgift gäller ett nytt prov, så det gamla svaret försvinner.
  await page.getByLabel('Courtageklass hos Avanza').selectOption('egen');
  await page.getByLabel('Avgift per affär, %').fill('1');
  await expect(page.getByText(/^Bara 5 affärer i provet/)).toHaveCount(0);
});

test('swing: courtageklasserna räknas med minimibelopp och jämförs', async ({ page }) => {
  await loggaIn(page);
  await page.goto('/kapital/graf/aktie/5000');
  await page.getByRole('tab', { name: 'Swing' }).click();
  await expect(page.getByText(/från 3 till 20 procent/)).toBeVisible();
  await page.getByLabel('Startbelopp, kr').fill('16000');
  await expect(page.getByText(/är Small billigast/)).toBeVisible();
  await page.getByRole('button', { name: 'Prova alla fönster' }).click();
  await page.getByRole('button', { name: /^K 7, S 10:/ }).click();
  const klasser = page.getByLabel('Samma regel i varje courtageklass');
  for (const namn of ['Mini', 'Small', 'Medium', 'Fast pris']) await expect(klasser.getByText(namn, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
  await klasser.scrollIntoViewIfNeeded();
  await bild(page, 'graf-swing');
  // Klasserna gäller bara svenska aktier. Bolag 2 handlas i dollar.
  await page.goto('/kapital/graf/aktie/5001');
  await expect(page.getByLabel('Avgift per affär, %')).toBeVisible();
  await expect(page.getByLabel('Courtageklass hos Avanza')).toHaveCount(0);
});

test('sållningen: gränser, färdiga urval och krypto som leder till grafen', async ({ page }) => {
  await loggaIn(page);
  await page.goto('/kapital/tips');
  await expect(page.getByText(/Listorna inlästa/).first()).toBeVisible();
  await page.goto('/kapital/analys');
  const traffar = page.getByRole('list', { name: 'Träffar' }).getByRole('link');
  await expect(traffar).toHaveCount(30);
  await page.getByRole('button', { name: 'Billiga och lönsamma' }).click();
  // P/E 10 till 15 och minst 15 % på kapitalet: de sex första bolagen.
  await expect(traffar).toHaveCount(6);
  await page.getByRole('group', { name: 'P/E' }).getByLabel('Högst').fill('12');
  await expect(traffar).toHaveCount(3);
  await bild(page, 'sallning');
  await page.getByRole('tab', { name: 'Fonder' }).click();
  await expect(traffar).toHaveCount(40);

  await page.getByRole('tab', { name: 'Krypto' }).click();
  // Bara de två som har kurser visas. SOL har inte handlats i ett år.
  await expect(traffar).toHaveCount(2);
  await expect(page.getByRole('link', { name: /^Solana.*året saknas/ })).toBeVisible();
  await page.getByRole('link', { name: /^Bitcoin/ }).click();
  await expect(page.getByRole('img', { name: /^Bitcoin, 1100 staplar/ })).toBeVisible();
  await expect(page.getByText(/Binance Vision/)).toBeVisible();
  await page.getByRole('button', { name: 'Månad', exact: true }).click();
  await expect(page.getByRole('img', { name: /^Bitcoin, 3[67] staplar/ })).toBeVisible();
});

test('grafen: utan inloggning, okänt papper och kurser som saknas', async ({ page, request }) => {
  expect((await request.get('/api/graf/krypto/BTC')).status()).toBe(401);
  expect((await request.get('/api/krypto')).status()).toBe(401);
  await loggaIn(page);
  const svar = (vag) => page.evaluate(async (v) => (await fetch(v)).status, vag);
  expect(await svar('/api/graf/krypto/constructor')).toBe(404);
  expect(await svar('/api/graf/krypto/BTC?u=10m')).toBe(404);
  expect(await svar('/api/graf/aktie/..%2Fx')).toBe(404);
  await page.goto('/kapital/graf/krypto/ETH');
  await expect(page.getByRole('alert').filter({ hasText: 'gick inte att hämta' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Försök igen' })).toBeVisible();
});
