import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { flyttaManad } from '../../lib/fastakostnader.ts';
import { monthLabel, today } from '../../lib/utils.ts';

const NU = today().slice(0, 7);
const START = flyttaManad(NU, -3);
const ark = (page, rubrik) =>
  page.locator('.k-sheet').filter({ has: page.getByRole('heading', { name: rubrik, exact: true }) });
const spara = (form) => form.getByRole('button', { name: 'Spara', exact: true }).click();

test.beforeEach(async ({ page }) => {
  await page.goto('/login');
  await page.fill('input[type=email]', `${randomUUID()}@example.com`);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.waitForURL('/');

  // Fliken ska gå att använda i ett bolag som ännu inte har några affärer.
  await page.goto('/foretag');
  await page.getByRole('tab', { name: 'Kostnader' }).click();
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  const form = ark(page, 'Fast kostnad');
  await form.getByLabel('Från och med').fill(START);
  await form.getByLabel('Belopp per månad').fill('10 000');
  await spara(form);
  await expect(page.getByText(`från ${monthLabel(START)}`)).toBeVisible();
});

const resultat = async (page, text) => {
  await page.getByRole('tab', { name: 'Översikt' }).click();
  await expect(page.getByText(text).first()).toBeVisible();
};

test('en löpande kostnad dras av den här månaden, även på Hem', async ({ page }) => {
  await resultat(page, /minus 10\s000\skr fasta kostnader/);
  await page.goto('/');
  await expect(page.getByText(/minus 10\s000\skr i fasta/)).toBeVisible();
});

test('höjt belopp gäller från vald månad och lämnar historiken', async ({ page }) => {
  await page.getByRole('button', { name: /^Lokal från/ }).click();
  const form = ark(page, 'Ändra fast kostnad');
  await form.getByLabel('Belopp per månad').fill('12 000');
  await expect(form.getByLabel('Nytt belopp från')).toHaveValue(NU);
  await spara(form);
  await expect(page.getByText(`slutade ${monthLabel(flyttaManad(NU, -1))}`)).toBeVisible();
  await expect(page.getByText(/^10\s000\skr$/)).toBeVisible();
  await resultat(page, /minus 12\s000\skr fasta kostnader/);
});

test('rättat belopp gäller alla månader och ger ingen ny rad', async ({ page }) => {
  await page.getByRole('button', { name: /^Lokal från/ }).click();
  const form = ark(page, 'Ändra fast kostnad');
  await form.getByLabel('Belopp per månad').fill('9 000');
  await form.getByRole('button', { name: 'Alla månader' }).click();
  await spara(form);
  await expect(page.getByRole('button', { name: /^Lokal från/ })).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^Lokal från/ })).toContainText(/9\s000/);
});

test('en avslutad kostnad belastar inte den här månaden', async ({ page }) => {
  await page.getByRole('button', { name: /^Lokal från/ }).click();
  const form = ark(page, 'Ändra fast kostnad');
  await form.getByLabel('Sista månad (valfri)').fill(flyttaManad(NU, -1));
  await spara(form);
  await resultat(page, /minus 0\skr fasta kostnader/);
});

test('ett misslyckat byte sparar ingenting och behåller formuläret', async ({ page }) => {
  let skrivningar = 0;
  await page.route('**/rest/v1/fixed_costs*', (route) => {
    if (route.request().method() === 'GET') return route.fallback();
    skrivningar += 1;
    return route.fulfill({ status: 400, json: { message: 'databasen nere' } });
  });
  await page.getByRole('button', { name: /^Lokal från/ }).click();
  const form = ark(page, 'Ändra fast kostnad');
  await form.getByLabel('Belopp per månad').fill('12 000');
  await spara(form);
  await expect(form.getByRole('alert')).toContainText('Inte sparat');
  await expect(form.getByLabel('Belopp per månad')).toHaveValue('12 000');
  // Ett enda anrop: annars kan den gamla raden avslutas utan att en ny tar vid.
  expect(skrivningar).toBe(1);
});
