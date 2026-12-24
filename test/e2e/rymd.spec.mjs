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

/** Väljer att appen ska följa enhetens Minska rörelse. */
const foljEnheten = (page) =>
  page.context().addCookies([{ name: 'jarvis.rorelse', value: 'enhet', url: 'http://localhost:3999' }]);

test('telefonens Minska rörelse släcker inte appen när full rörelse är vald', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await loggaIn(page);
  await expect(page.locator('html[data-rymd=""]')).toBeAttached();
  expect(await ritade(page, 700)).toBeGreaterThan(5);
  // Siffran i ringen vajar med kärnan.
  const lutning = () => page.locator('[data-svav]').last().evaluate((el) => el.style.transform);
  const forst = await lutning();
  await expect.poll(lutning).not.toBe(forst);

  // Korten reser sig vid flikbytet, och efteråt finns ingen transform kvar.
  await page.evaluate(() => {
    window.startade = [];
    document.addEventListener('animationstart', (e) => window.startade.push([e.animationName, getComputedStyle(e.target).animationDuration]));
  });
  await page.getByRole('navigation', { name: 'Huvudmeny' }).getByRole('link', { name: 'Kapital' }).click();
  await expect.poll(() => page.evaluate(() => window.startade)).toContainEqual(['res-upp', '0.82s']);
  await expect
    .poll(() => page.locator('.page-pad .pane').first().evaluate((el) => getComputedStyle(el).transform))
    .toBe('none');
});

test('korten reser sig utan rullstyrd CSS, och det som syns först står still', async ({ page }) => {
  await loggaIn(page);
  await page.goto('/');
  await expect(page.locator('html[data-rymd]')).toBeAttached();
  await expect(page.locator('.page-pad .pane').first()).not.toHaveAttribute('data-in');
  const sist = page.locator('.page-pad .pane').last();
  await expect(sist).not.toHaveAttribute('data-in');
  await page.evaluate(() => document.querySelector('.k-page').scrollTo(0, 1e6));
  await expect(sist).toHaveAttribute('data-in', '');
  expect(await sist.evaluate((el) => getComputedStyle(el).animationTimeline)).toBe('auto');
});

test('valet Följ enheten stänger av allt och ligger kvar', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await loggaIn(page);
  await page.goto('/konto');
  await expect(page.locator('html[data-rymd=""]')).toBeAttached();
  await page.getByRole('tab', { name: 'Följ enheten' }).click();
  await expect(page.locator('html[data-rymd="stilla"]')).toBeAttached();
  await page.reload();
  await expect(page.locator('html[data-rorelse="enhet"]')).toBeAttached();
  await expect(page.getByRole('tab', { name: 'Följ enheten' })).toHaveAttribute('aria-selected', 'true');
  expect(await page.locator('.pane').first().evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
});

test('iPhone får taggen som låter appen rita ända upp', async ({ page }) => {
  await page.goto('/login');
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute('content', 'yes');
});

test('med minskad rörelse står rummet still för den som följer enheten', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await foljEnheten(page);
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

/** Räknar ritade bilder under en stund. */
const ritade = (page, ms) =>
  page.evaluate(async (ms) => {
    let n = 0;
    const p = WebGL2RenderingContext.prototype;
    const forr = p.clear;
    p.clear = function (...a) {
      n++;
      return forr.apply(this, a);
    };
    await new Promise((r) => setTimeout(r, ms));
    p.clear = forr;
    return n;
  }, ms);

test('en telefon som inte hinner med får färre bilder, aldrig ett stillastående rum', async ({ page }) => {
  // Var bild dröjer 70 ms, som när en telefon går tungt.
  await page.addInitScript(() => {
    window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 70);
    window.cancelAnimationFrame = (id) => clearTimeout(id);
  });
  await loggaIn(page);
  await expect(page.locator('html[data-rymd]')).toBeAttached();
  await expect(page.locator('html[data-rymd="sparsam"]')).toBeAttached({ timeout: 15_000 });
  expect(await ritade(page, 1_000)).toBeGreaterThan(5);
});

test('tappar telefonen grafiken utan att ge tillbaka den startar rummet om', async ({ page }) => {
  await loggaIn(page);
  await expect(page.locator('html[data-rymd]')).toBeAttached();
  await page.evaluate(() => {
    const gl = document.querySelector('canvas.rymd').getContext('webgl2');
    gl.getExtension('WEBGL_lose_context').loseContext();
  });
  await expect(page.locator('html[data-rymd]')).toHaveCount(0);
  await expect(page.locator('html[data-rymd]')).toBeAttached();
  expect(await ritade(page, 500)).toBeGreaterThan(5);
});

test('Konto säger när det är telefonens inställning som stänger av rörelsen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await foljEnheten(page);
  await loggaIn(page);
  await page.goto('/konto');
  await expect(page.locator('html[data-rymd="stilla"]')).toBeAttached();
  await page.getByRole('button', { name: 'Prova anslutningarna' }).click();
  await expect(page.getByText(/Du har valt att följa enheten/)).toBeVisible({ timeout: 15_000 });
});

test('kärnan följer telefonens lutning först när man bett om det', async ({ page }) => {
  await page.addInitScript(() => {
    const riktig = window.matchMedia.bind(window);
    window.matchMedia = (q) => (q === '(pointer: coarse)' ? { ...riktig(q), matches: true } : riktig(q));
  });
  await page.context().grantPermissions(['gyroscope', 'accelerometer']);
  await loggaIn(page);
  // Sidvridningen i grader efter att telefonen lutats åt höger. Vajandet är högst fem.
  const luta = () =>
    page.evaluate(async () => {
      for (const gamma of [0, 20]) {
        window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 50, gamma }));
      }
      await new Promise((r) => setTimeout(r, 900));
      return Number(document.querySelector('[data-svav]').style.transform.match(/rotateY\((.+?)deg/)[1]);
    });
  await expect(page.locator('html[data-rymd]')).toBeAttached();
  expect(await luta()).toBeLessThan(6);
  await page.goto('/konto');
  await page.getByRole('button', { name: 'Låt kärnan följa telefonen' }).click();
  await expect(page.getByRole('button', { name: 'Sluta följa telefonen' })).toBeVisible();
  await page.goto('/');
  await expect(page.locator('html[data-rymd]')).toBeAttached();
  await page.waitForTimeout(300);
  expect(await luta()).toBeGreaterThan(6.5);
});
