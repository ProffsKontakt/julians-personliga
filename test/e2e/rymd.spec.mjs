import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

async function loggaIn(page) {
  await page.goto('/login');
  await page.fill('input[type=email]', `${randomUUID()}@example.com`);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.waitForURL('/');
}

test('rummet startar utan fel, överlever flikbyten och ligger under innehållet', async ({ page }) => {
  const fel = [];
  page.on('console', (m) => m.type() === 'error' && fel.push(m.text()));
  page.on('pageerror', (e) => fel.push(e.message));
  await loggaIn(page);
  await expect(page.locator('html[data-rymd]')).toBeAttached();
  const samma = await page.locator('canvas.rymd').elementHandle();
  for (const flik of ['Företag', 'Kapital', 'Kvitton', 'Kraft', 'Hem']) {
    await page.getByRole('navigation', { name: 'Huvudmeny' }).getByRole('link', { name: flik }).click();
    // Varje skärm ger kärnan exakt en synlig plats.
    await expect(page.locator('[data-karna]:visible')).toHaveCount(1);
  }
  expect(await samma.evaluate((el) => el.isConnected)).toBe(true);
  expect(await samma.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');
  expect(fel).toEqual([]);
});

test('utan WebGL står den stilla bakgrunden kvar och appen fungerar', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await loggaIn(page);
  await expect(page.getByText('Resultat', { exact: true }).first()).toBeVisible();
  await page.waitForTimeout(600);
  await expect(page.locator('html[data-rymd]')).toHaveCount(0);
  await expect(page.locator('.ambient')).toBeAttached();
});

test('med minskad rörelse står rummet still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await loggaIn(page);
  await expect(page.locator('html[data-rymd]')).toBeAttached();
  await page.waitForTimeout(500);
  const ritningar = await page.evaluate(async () => {
    let n = 0;
    const p = WebGL2RenderingContext.prototype;
    const forr = p.clear;
    p.clear = function (...a) {
      n++;
      return forr.apply(this, a);
    };
    await new Promise((r) => setTimeout(r, 700));
    return n;
  });
  expect(ritningar).toBe(0);
});

test('stängda ark syns aldrig, inte ens medan sidan fälls in', async ({ page }) => {
  await loggaIn(page);
  await page.getByRole('navigation', { name: 'Huvudmeny' }).getByRole('link', { name: 'Kapital' }).click();
  await expect(page.locator('.k-sheet').first()).toBeAttached();
  await expect(page.locator('.k-sheet:visible')).toHaveCount(0);
  await page.locator('.topprad').getByRole('button', { name: 'Lägg till innehav' }).click();
  await expect(page.locator('.k-sheet:visible')).toHaveCount(1);
  await page.locator('.k-sheet:visible').getByRole('button', { name: 'Avbryt' }).click();
  await expect(page.locator('.k-sheet:visible')).toHaveCount(0);
});
