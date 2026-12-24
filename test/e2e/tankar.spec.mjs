import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

async function loggaIn(page) {
  await page.goto('/login');
  await page.fill('input[type=email]', `${randomUUID()}@example.com`);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.waitForURL('/');
}

test('en tanke skrivs ned på Hem, fylls på, flyttas och tas bort', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await loggaIn(page);

  const falt = page.getByLabel('Skriv ned en tanke');
  await expect(page.getByRole('button', { name: 'Spara tanken' })).toBeDisabled();
  await falt.fill('Bygg en drönare');
  await falt.press('Enter');
  await expect(page.getByText('Nedskriven.')).toBeVisible();
  await expect(falt).toHaveValue('');
  if (process.env.BILD) {
    await page.screenshot({ path: `${process.env.BILD}/hem.png`, fullPage: false });
    await falt.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${process.env.BILD}/hem-tanke.png` });
  }

  await page.getByRole('link', { name: 'Visa 1' }).click();
  await page.waitForURL('/tankar');
  await expect(page.getByText('1 tanke att ta vidare').filter({ visible: true })).toBeVisible();
  await expect(page.locator('[data-karna]:visible')).toHaveCount(1);

  if (process.env.BILD) {
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${process.env.BILD}/board.png` });
  }
  await page.getByRole('button', { name: /^Bygg en drönare/ }).click();
  const ark = page.locator('.k-sheet');
  await ark.getByLabel('Anteckningar').fill('Första steget: räkna på motorerna.\nLång rad '.padEnd(400, 'x'));
  await expect(ark.getByRole('button', { name: 'Spara', exact: true })).toBeInViewport({ ratio: 1 });
  await ark.getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(page.getByText(/räkna på motorerna/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);

  await page.getByRole('button', { name: 'Sätt igång: Bygg en drönare' }).click();
  await expect(page.getByRole('tab', { name: 'På gång 1' })).toBeVisible();
  await page.getByRole('tab', { name: 'På gång 1' }).click();
  await page.getByRole('button', { name: 'Markera klar: Bygg en drönare' }).click();

  await page.reload();
  await page.getByRole('tab', { name: 'Klart 1' }).click();
  await page.getByRole('button', { name: /^Bygg en drönare/ }).click();
  await ark.getByRole('button', { name: 'Ta bort Bygg en drönare' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ta bort', exact: true }).click();
  await expect(page.getByText('Inget klart än.')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Klart 0' })).toBeVisible();
});

test('misslyckas sparandet står tanken kvar', async ({ page }) => {
  await loggaIn(page);
  await page.goto('/tankar');
  await page.route('**/rest/v1/tankar*', (r) =>
    r.request().method() === 'POST' ? r.fulfill({ status: 500, json: { message: 'nere' } }) : r.fallback(),
  );
  await page.getByLabel('Skriv ned en tanke').fill('Får inte försvinna');
  await page.getByRole('button', { name: 'Spara tanken' }).click();
  await expect(page.getByText(/^Inte sparat\./)).toBeVisible();
  await expect(page.getByLabel('Skriv ned en tanke')).toHaveValue('Får inte försvinna');
});

test('på en dator ligger de tre lägena bredvid varandra', async ({ page }) => {
  await page.setViewportSize({ width: 1288, height: 900 });
  await loggaIn(page);
  await page.getByRole('link', { name: 'Tankar', exact: true }).click();
  await page.waitForURL('/tankar');
  for (const [i, t] of ['Lär mig segla', 'Bygg en drönare', 'Skriv en bok'].entries()) {
    await page.getByLabel('Skriv ned en tanke').fill(t);
    await page.getByRole('button', { name: 'Spara tanken' }).click();
    await expect(page.getByRole('region', { name: 'Idéer' }).getByRole('listitem')).toHaveCount(i + 1);
  }
  await page.getByRole('button', { name: 'Sätt igång: Lär mig segla' }).click();
  await expect(page.getByRole('region', { name: 'På gång' }).getByText('Lär mig segla')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Klart' })).toBeVisible();
  if (process.env.BILD) {
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${process.env.BILD}/dator.png` });
  }
});
