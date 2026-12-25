import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

async function bild(page, namn) {
  if (!process.env.BILD) return;
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${process.env.BILD}/${namn}.png` });
}
async function loggaIn(page) {
  await page.goto('/login');
  const epost = `${randomUUID()}@example.com`;
  await page.fill('input[type=email]', epost);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.waitForURL('/');
  return epost;
}
const ruta = (page) => page.getByRole('dialog', { name: 'Jarvis', exact: true });
const oppna = (page) => page.getByRole('button', { name: 'Fråga Jarvis' }).first().click();
async function skriv(page, text) {
  await ruta(page).getByLabel('Skriv till Jarvis').fill(text);
  await ruta(page).getByRole('button', { name: 'Skicka' }).click();
}

test('samtalet: beloppen visas men skickas aldrig, och svaret sparas', async ({ page, request }) => {
  const epost = await loggaIn(page);
  await request.post(`http://localhost:54999/fyll/${epost}`);
  await page.goto('/foretag');
  await oppna(page);
  await expect(ruta(page).getByText(/^Till din tjänst/)).toBeVisible();
  await bild(page, 'jarvis-tom');
  await ruta(page).getByRole('button', { name: 'Når vi målet i den här takten?' }).click();
  await expect(ruta(page).getByText('Ni har sålt för 300 000 kr den här månaden.')).toBeVisible();
  await expect(ruta(page).getByText('Påhittat: (beloppet saknas)')).toBeVisible();

  const unik = `Hur går det? ${randomUUID()}`;
  await skriv(page, unik);
  await expect(ruta(page).getByText('Ni har sålt för')).toHaveCount(2);
  const fick = await (await request.get(`http://localhost:54999/jarvis/${encodeURIComponent(unik)}`)).json();
  const allt = JSON.stringify(fick.messages);
  expect(allt).toContain('300 vunna');
  expect(allt).toContain('sidan Företag');
  // Den förra frågan följer med, med namnet på beloppet i stället för kronorna.
  expect(allt).toMatch(/Ni har sålt för \{\{bolag\.\d{4}-\d\d\.ordervarde\}\}/);
  expect(allt.replace(/[\s\u00a0]/g, '')).not.toMatch(/300000|180000|Kund\d/);
  await bild(page, 'jarvis-svar');

  await page.reload();
  await oppna(page);
  await expect(ruta(page).getByText('Ni har sålt för 300 000 kr den här månaden.')).toHaveCount(2);
  await ruta(page).getByRole('button', { name: 'Rensa samtalet' }).click();
  await ruta(page).getByRole('button', { name: 'Ta bort', exact: true }).click();
  await expect(ruta(page).getByText(/^Till din tjänst/)).toBeVisible();
  await page.reload();
  await oppna(page);
  await expect(ruta(page).getByText(/^Till din tjänst/)).toBeVisible();
});

test('svaret skrivs klart fast rutan stängs, sidan byts eller appen laddas om', async ({ page }) => {
  await loggaIn(page);
  await page.getByRole('button', { name: 'Fråga om fonderna, bolaget eller läget' }).click();
  await skriv(page, 'Svara långsamt');
  await expect(ruta(page).getByText('Ni har sålt för')).toBeVisible();
  // Ett halvt namn på ett belopp syns aldrig.
  await expect(ruta(page).getByText('{{')).toHaveCount(0);
  await ruta(page).getByRole('button', { name: 'Stäng' }).click();
  await expect(ruta(page)).toBeHidden();
  await page.getByRole('navigation', { name: 'Huvudmeny' }).getByRole('link', { name: 'Kapital' }).click();
  await page.waitForURL('/kapital');
  await oppna(page);
  await expect(ruta(page).getByText('Påhittat: (beloppet saknas)')).toBeVisible();

  await skriv(page, 'Svara långsamt igen');
  await expect(ruta(page).getByText('Läser siffrorna…')).toBeVisible();
  await page.reload();
  await oppna(page);
  await expect(ruta(page).getByText('Svara långsamt igen')).toBeVisible({ timeout: 15_000 });
  await expect(ruta(page).getByText('Påhittat: (beloppet saknas)')).toHaveCount(2);
});

test('skrivfältet ligger kvar i underkanten i ett långt samtal, och det senaste syns', async ({ page }) => {
  await loggaIn(page);
  await oppna(page);
  for (let i = 1; i <= 5; i++) {
    await skriv(page, `Fråga ${i}`);
    await expect(ruta(page).getByText('Påhittat')).toHaveCount(i);
  }
  const falt = await ruta(page).getByLabel('Skriv till Jarvis').boundingBox();
  expect(falt.y + falt.height).toBeGreaterThan(780);
  expect(falt.y + falt.height).toBeLessThanOrEqual(852);
  await expect(ruta(page).getByText('Påhittat').last()).toBeInViewport();
  await expect(ruta(page).getByRole('button', { name: 'Stäng' })).toBeInViewport();
  await expect(ruta(page).getByText('Fråga 1', { exact: true })).not.toBeInViewport();
});

test('på dator nås Jarvis från sidoraden, och retur skickar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await loggaIn(page);
  await page.getByRole('complementary').getByRole('button', { name: 'Fråga Jarvis' }).click();
  await ruta(page).getByLabel('Skriv till Jarvis').fill('Hej');
  await page.keyboard.press('Enter');
  await expect(ruta(page).getByText('Ni har sålt för')).toBeVisible();
  await bild(page, 'jarvis-dator');
});

test('utan inloggning svarar ingenting', async ({ request }) => {
  expect((await request.post('/api/jarvis', { data: {} })).status()).toBe(401);
});
