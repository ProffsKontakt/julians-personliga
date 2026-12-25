import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page, request }) => {
  const email = `${randomUUID()}@example.com`;
  await page.goto('/login');
  await page.fill('input[type=email]', email);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.waitForURL('/');
  await request.post(`http://localhost:54999/fyll/${email}`);
});

test('varje flik har en egen adress som går att öppna direkt', async ({ page }) => {
  await page.goto('/foretag');
  for (const [flik, vag] of [['Mål', '/foretag/mal'], ['Affärer', '/foretag/affarer'], ['Analys', '/foretag/analys'], ['Kostnader', '/foretag/kostnader'], ['Översikt', '/foretag']]) {
    await page.getByRole('tab', { name: flik }).click();
    await expect(page).toHaveURL(vag);
  }
  await page.goto('/foretag/kostnader');
  await expect(page.getByRole('tab', { name: 'Kostnader' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Inga fasta kostnader inlagda.')).toBeVisible();
});

for (const [namn, viewport] of [['telefon', { width: 393, height: 852 }], ['dator', { width: 1288, height: 900 }]]) {
  test(`kundkortet kommer från höger och fyller höjden (${namn})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/foretag/affarer');
    const kort = page.getByRole('dialog', { name: 'Kundkort' });
    // Mäts i samma stund som animationen startar. Efteråt kan den redan vara slut.
    // Den spolas till början: hela kortet ligger då till höger om skärmen.
    await page.evaluate(() => {
      window.kortetsStart = new Promise((klar) => {
        document.addEventListener('animationstart', ({ target: el, animationName }) => {
          if (animationName !== 'fran-hoger') return;
          const [a] = el.getAnimations();
          a.pause();
          a.currentTime = 0;
          const x = el.getBoundingClientRect();
          a.play();
          klar({ vanster: x.left, topp: x.top });
        });
      });
    });
    await page.getByRole('button', { name: /^Kund 0 / }).click();
    const start = await page.evaluate(() => window.kortetsStart);
    expect(start).toEqual({ vanster: viewport.width, topp: 0 });
    await expect.poll(async () => (await kort.boundingBox()).x + (await kort.boundingBox()).width).toBe(viewport.width);
    expect((await kort.boundingBox()).height).toBe(viewport.height);

    await expect(page).toHaveURL(/affar=/);
    await page.goBack();
    await expect(kort).toBeHidden();
    await page.goForward();
    await expect(kort).toBeVisible();
    await page.reload();
    await expect(kort.getByRole('heading', { name: 'Kund 0' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(kort).toBeHidden();
    await expect(page).toHaveURL('/foretag/affarer');
  });
}

test('en handskriven affär ändras från kortet', async ({ page }) => {
  await page.goto('/foretag/affarer');
  await page.getByRole('button', { name: /^Kund 0 / }).click();
  await page.getByRole('button', { name: 'Ändra affären' }).click();
  const ark = page.locator('.k-sheet').filter({ hasText: 'Ändra affär' });
  await expect(page.getByRole('dialog', { name: 'Kundkort' })).toBeHidden();
  await expect(ark.getByLabel('Kund')).toHaveValue('Kund 0');
  await ark.getByLabel('Kund').fill('Nytt namn');
  await ark.getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Nytt namn/ })).toBeVisible();
});

test('månadsvalet filtrerar och följer med mellan flikarna', async ({ page }) => {
  await page.goto('/foretag/affarer');
  const period = page.getByLabel('Period');
  await expect(page.getByText('300 vunna', { exact: true })).toBeVisible();
  await expect(period).toHaveValue('alla');
  const manad = await period.locator('option').nth(1).getAttribute('value');
  await period.selectOption(manad);
  await expect(page.getByText('300 vunna', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Översikt' }).click();
  await expect(period).toHaveValue(manad);
});
