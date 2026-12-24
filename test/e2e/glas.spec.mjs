import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

async function loggaIn(page, vag = '/') {
  await page.goto('/login');
  await page.fill('input[type=email]', `${randomUUID()}@example.com`);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.waitForURL('/');
  if (vag !== '/') await page.goto(vag);
}

const filter = (page) =>
  page.evaluate(
    () =>
      [...document.querySelectorAll('*')].filter(
        (el) => getComputedStyle(el).backdropFilter !== 'none',
      ).length,
  );
const meny = (page) => page.getByRole('navigation', { name: 'Huvudmeny' });

/** Avståndet mellan linsens mitt och en fliks mitt. */
const glapp = (page, namn) =>
  meny(page).evaluate((nav, namn) => {
    const mitt = (el) => {
      const r = el.getBoundingClientRect();
      return r.left + r.width / 2;
    };
    const flik = [...nav.querySelectorAll('a')].find((a) => a.textContent === namn);
    return Math.abs(mitt(nav.querySelector('.lins')) - mitt(flik));
  }, namn);

test('linsen följer med till nästa sida och kopian ligger rätt', async ({ page }) => {
  await loggaIn(page);
  await meny(page).getByRole('link', { name: 'Kvitton' }).click();
  await page.waitForURL('/kvitton');
  await expect.poll(() => glapp(page, 'Kvitton')).toBeLessThan(1);
  await expect(meny(page).getByRole('link', { name: 'Kvitton' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  // Kopian i linsen ska vara centrerad över samma ikon som originalet.
  const fel = await meny(page).evaluate((nav) => {
    const mitt = (el) => {
      const r = el.getBoundingClientRect();
      return r.left + r.width / 2;
    };
    return Math.abs(
      mitt(nav.querySelectorAll('.linskopia .flik')[3]) - mitt(nav.querySelectorAll('a')[3]),
    );
  });
  expect(fel).toBeLessThan(1);

  await page.goBack();
  await expect.poll(() => glapp(page, 'Hem')).toBeLessThan(1);
});

test('linsen går att dra till en annan flik, och ett avbrutet drag byter inte sida', async ({
  page,
}) => {
  await loggaIn(page);
  const hem = await meny(page).getByRole('link', { name: 'Hem' }).boundingBox();
  const kapital = await meny(page).getByRole('link', { name: 'Kapital' }).boundingBox();
  const y = hem.y + hem.height / 2;

  await page.mouse.move(hem.x + 30, y);
  await page.mouse.down();
  await page.mouse.move(kapital.x + 30, y, { steps: 6 });
  await page.mouse.move(hem.x + 34, y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => glapp(page, 'Hem')).toBeLessThan(1);
  await expect(page).toHaveURL('/');

  await page.mouse.move(hem.x + 30, y);
  await page.mouse.down();
  await page.mouse.move(kapital.x + 36, y, { steps: 6 });
  await page.mouse.up();
  await page.waitForURL('/kapital');
  await expect.poll(() => glapp(page, 'Kapital')).toBeLessThan(1);

  // Ett vanligt tryck efter draget får inte sväljas.
  await meny(page).getByRole('link', { name: 'Kraft' }).click();
  await page.waitForURL('/kraft');
});

test('toppknappen ligger kvar när man rullar', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 400 });
  await loggaIn(page, '/kapital');
  await expect(page.getByRole('heading', { name: 'Kapital', level: 1 }).first()).toBeVisible();
  await page.evaluate(() => (document.querySelector('.k-page').scrollTop = 260));
  await expect(page.locator('.topprad')).toHaveAttribute('data-rullad', '');
  const knapp = page.locator('.topprad').getByRole('button', { name: 'Lägg till innehav' });
  await expect(knapp).toBeInViewport();
  await knapp.click();
  await expect(page.locator('.k-sheet').filter({ hasText: 'Nytt innehav' })).toBeInViewport();
});

test('högst två filterlager, även med ett ark öppet', async ({ page }) => {
  await loggaIn(page);
  for (const vag of ['/', '/foretag', '/foretag/mal', '/foretag/affarer', '/foretag/analys', '/foretag/kostnader', '/kapital', '/kvitton', '/kraft', '/tankar', '/konto']) {
    await page.goto(vag);
    await expect(meny(page)).toBeVisible();
    expect(await filter(page), vag).toBeLessThanOrEqual(2);
  }
  await page.goto('/kapital');
  await page.locator('.topprad').getByRole('button', { name: 'Lägg till innehav' }).click();
  await expect.poll(() => filter(page)).toBe(1);
});
