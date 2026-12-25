import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('ett mål går att sätta, läsa, ändra och ta bort', async ({ page, request }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  const email = `${randomUUID()}@example.com`;
  await page.goto('/login');
  await page.fill('input[type=email]', email);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.waitForURL('/');
  // 300 affärer à 1 000 kr, vunna den här månaden.
  await request.post(`http://localhost:54999/fyll/${email}`);

  await page.goto('/foretag/mal');
  await expect(page.getByRole('tab', { name: 'Mål' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Sätt ett mål' }).click();
  const ark = page.locator('.k-sheet').filter({ hasText: 'Nytt mål' });
  const spara = ark.getByRole('button', { name: 'Spara', exact: true });
  await expect(spara).toBeDisabled();
  const ar = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' }).slice(0, 4);
  await ark.getByLabel('Namn').fill('Testmålet');
  await ark.getByLabel('Första månaden').fill(`${ar}-12`);
  await ark.getByLabel('Sista månaden').fill(`${ar}-01`);
  await ark.getByLabel('Ordervärde').fill('1 200 000');
  await expect(ark.getByText('Sista månaden kan inte ligga före den första.')).toBeVisible();
  await ark.getByLabel('Första månaden').fill(`${ar}-01`);
  await ark.getByLabel('Sista månaden').fill(`${Number(ar) + 1}-12`);
  await ark.getByLabel('Resultatmarginal').fill('12,5');
  await spara.click();

  await expect(page.getByRole('heading', { name: 'Testmålet' })).toBeVisible();
  await expect(page.getByText(/^900\s000\skr$/)).toBeVisible();
  await expect(page.getByText(/25\s% av målet/)).toBeVisible();
  await expect(page.getByText('Kräver en hel månad med fasta kostnader')).toBeVisible();
  // Alla fem flikarna ryms på en telefon.
  await expect(page.getByRole('tab', { name: 'Kostnader' })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);

  // Ändrar den andra ägaren målet syns det när appen tas fram igen.
  await request.post(`http://localhost:54999/kollegan/${email}`);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByText(/13\s% av målet/)).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Ändra målet' }).click();
  const andra = page.locator('.k-sheet').filter({ hasText: 'Ändra mål' });
  await expect(andra.getByLabel('Resultatmarginal')).toHaveValue('12,5');
  await andra.getByLabel('Ordervärde').fill('200 000');
  await andra.getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(page.getByText('Målet är nått')).toBeVisible();

  await page.getByRole('button', { name: 'Ta bort målet Testmålet' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ta bort', exact: true }).click();
  await expect(page.getByText('Inget mål satt')).toBeVisible();
});
