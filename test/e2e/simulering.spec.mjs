import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

async function loggaIn(page, epost) {
  await page.goto('/login');
  await page.fill('input[type=email]', epost);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.waitForURL('/');
}
const bild = async (page, namn) => {
  if (!process.env.BILD) return;
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${process.env.BILD}/${namn}.png`, fullPage: true });
};

// Id:t för den här adressen står i TIINGO_ANVANDARE i playwright.config.
test('handelstestet: utslaget, perioderna och läget just nu', async ({ page }) => {
  await loggaIn(page, 'simulering@example.com');
  await page.goto('/kapital');
  await page.getByRole('link', { name: /^Handelstest/ }).click();
  await page.waitForURL('/kapital/simulering');
  await expect(page.getByRole('heading', { name: /^Regeln (förlorade|slog)/ })).toBeVisible();
  await expect(page.getByText(/^I slutprovet, från januari 2017/)).toBeVisible();

  const forst = page.getByRole('table').first();
  await expect(forst.getByRole('row')).toHaveCount(4);
  const prov = await forst.innerText();
  await page.getByRole('tab', { name: 'Åren före' }).click();
  await expect.poll(() => forst.innerText()).not.toBe(prov);
  await expect(page.getByText('december 2016')).not.toHaveCount(0);

  await expect(page.getByText(/^Efter månadsslutet 2026-11-30/)).toBeVisible();
  await expect(page.getByText(/^(Äg|Stå utanför)$/)).toHaveCount(5);
  // Allt ryms på en telefon.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
  await bild(page, 'handelstest');
});

test('kurserna visas bara för den som äger nyckeln', async ({ page, playwright, baseURL }) => {
  await loggaIn(page, `${randomUUID()}@example.com`);
  await page.goto('/kapital/simulering');
  await expect(page.getByText(/får bara visas för den som äger nyckeln/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Försök igen' })).toHaveCount(0);
  const svar = await page.request.get('/api/kapital/simulering');
  expect(svar.status()).toBe(403);
  expect(Object.keys(await svar.json())).toEqual(['error', 'message']);

  const utloggad = await playwright.request.newContext({ baseURL });
  expect((await utloggad.get('/api/kapital/simulering')).status()).toBe(401);
  await utloggad.dispose();
});
