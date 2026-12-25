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

  // Ett nytt samtal börjar tomt. Det förra ligger kvar i biblioteket.
  await ruta(page).getByRole('button', { name: 'Nytt samtal' }).click();
  await expect(ruta(page).getByText(/^Till din tjänst/)).toBeVisible();
  await expect(ruta(page).getByRole('button', { name: 'Nytt samtal' })).toBeDisabled();
  await skriv(page, 'Vad äter jag?');
  await expect(ruta(page).getByText('Ni har sålt för')).toHaveCount(1);
  await ruta(page).getByRole('link', { name: 'Alla samtal' }).click();
  await page.waitForURL('/samtal');
  await expect(ruta(page)).toBeHidden();
  const idag = page.getByRole('region', { name: 'I dag' });
  await expect(idag.getByRole('listitem')).toHaveCount(2);
  await expect(idag.getByRole('listitem').first()).toContainText('Vad äter jag?');
  await expect(idag.getByRole('listitem').last()).toContainText('300 000 kr');
  await expect(idag.getByRole('listitem').last()).toContainText('2 frågor');

  // Att fortsätta ett äldre samtal lägger frågan där, inte i det senaste.
  await idag.getByRole('button', { name: /^Når vi målet/ }).click();
  await expect(ruta(page).getByText('Ni har sålt för')).toHaveCount(2);
  await skriv(page, 'En till');
  await expect(ruta(page).getByText('Ni har sålt för')).toHaveCount(3);
  await ruta(page).getByRole('button', { name: 'Stäng' }).click();
  await expect(idag.getByRole('listitem').first()).toContainText('3 frågor');

  await page.getByRole('button', { name: 'Ta bort samtalet Når vi målet i den här takten?' }).click();
  await page.getByRole('button', { name: 'Ta bort', exact: true }).click();
  await expect(idag.getByRole('listitem')).toHaveCount(1);
  // Det borttagna visas inte heller i rutan, som nyss hade det öppet.
  await oppna(page);
  await expect(ruta(page).getByText(/^Till din tjänst/)).toBeVisible();
});

test('biblioteket: sök, bläddra bakåt och gå till frågan om ett papper', async ({ page, request }) => {
  const epost = await loggaIn(page);
  await request.post(`http://localhost:54999/aldre/${epost}`);
  await page.getByRole('link', { name: 'Alla samtal' }).click();
  await page.waitForURL('/samtal');
  await expect(page.getByRole('region', { name: 'Mars 2025' }).getByRole('listitem')).toHaveCount(1);
  const alla = page.locator('main li, [aria-label$="2025"] li');
  await expect(alla).toHaveCount(40);
  await bild(page, 'bibliotek');
  await page.getByRole('button', { name: 'Visa äldre' }).click();
  await expect(alla).toHaveCount(46);
  await expect(page.getByRole('button', { name: 'Visa äldre' })).toHaveCount(0);

  await page.getByLabel('Sök i allt som sagts').fill('indexfond');
  await expect(alla).toHaveCount(1);
  await expect(alla.locator('mark')).toHaveText('Indexfond');
  await expect(alla).toContainText('4 321 kr');
  await bild(page, 'bibliotek-sok');
  await page.getByLabel('Sök i allt som sagts').fill('indexfond ingenting');
  await expect(page.getByText('Inget hittat')).toBeVisible();

  await page.getByLabel('Sök i allt som sagts').fill('bolag 1');
  await page.getByRole('link', { name: /^Bolag 1/ }).click();
  await page.waitForURL(/\/kapital\/analys\/aktie\/1/);
  await expect(page.getByRole('heading', { name: 'Är den dyr?' })).toBeVisible();
});

test('Jarvis minns äldre samtal, men aldrig beloppen i dem', async ({ page, request }) => {
  const epost = await loggaIn(page);
  await request.post(`http://localhost:54999/aldre/${epost}`);
  const fick = async (fraga) => (await (await request.get(`http://localhost:54999/jarvis/${encodeURIComponent(fraga)}`)).json()).messages;

  // En ny dag är ett nytt samtal, men det gamla följer med som minne.
  await oppna(page);
  await expect(ruta(page).getByText(/^Till din tjänst/)).toBeVisible();
  const ny = `Berätta om indexfonden ${randomUUID()}`;
  await skriv(page, ny);
  await expect(ruta(page).getByText('Ni har sålt för')).toBeVisible();
  const nya = await fick(ny);
  expect(nya).toHaveLength(3);
  expect(nya.at(-1).content).toContain('2025-03-01. Fråga: Vilken fond är störst?\nDitt svar: Indexfonden, med (beloppet då).');

  await ruta(page).getByRole('link', { name: 'Alla samtal' }).click();
  await page.getByRole('button', { name: /^Vilken fond är störst/ }).click();
  await expect(ruta(page).getByText('Indexfonden, med 4 321 kr.')).toBeVisible();
  await expect(ruta(page).getByText('lör 1 mars 2025')).toBeVisible();
  await bild(page, 'jarvis-gammalt');
  const mer = `Mer ${randomUUID()}`;
  await skriv(page, mer);
  await expect(ruta(page).getByText('I dag', { exact: true })).toBeVisible();
  const gamla = JSON.stringify(await fick(mer));
  expect(gamla).toContain('(2025-03-02) Och den minsta?');
  expect(gamla).toContain('Indexfonden, med (beloppet då).');
  expect(gamla).not.toContain('innehav.1.varde}}.');
});

test('byter man samtal medan ett svar skrivs hamnar det i rätt samtal', async ({ page }) => {
  await loggaIn(page);
  await oppna(page);
  await skriv(page, 'Svara långsamt');
  await expect(ruta(page).getByText('Ni har sålt för')).toBeVisible();
  await ruta(page).getByRole('button', { name: 'Nytt samtal' }).click();
  await expect(ruta(page).getByText(/^Till din tjänst/)).toBeVisible();
  await skriv(page, 'Snabb fråga');
  await expect(ruta(page).getByText('Påhittat')).toHaveCount(1);
  await expect(ruta(page).getByText('Svara långsamt')).toHaveCount(0);
  await page.waitForTimeout(2500);
  await expect(ruta(page).getByText('Påhittat')).toHaveCount(1);
  // Stängs rutan medan svaret skrivs dyker det upp i biblioteket när det är klart.
  await skriv(page, 'Svara långsamt igen');
  await ruta(page).getByRole('link', { name: 'Alla samtal' }).click();
  const rader = page.getByRole('region', { name: 'I dag' }).getByRole('listitem');
  await expect(rader).toHaveCount(2);
  await expect(rader.first()).toContainText('2 frågor');
  await expect(rader.last()).toContainText('1 fråga');
});

test('svaret skrivs klart fast rutan stängs, sidan byts eller appen laddas om', async ({ page }) => {
  await loggaIn(page);
  // Fältet och knappen till biblioteket delar en rad.
  const falt = page.getByRole('button', { name: 'Vad vill du veta?' });
  const alla = await page.getByRole('link', { name: 'Alla samtal' }).boundingBox();
  const matt = await falt.boundingBox();
  expect(alla.width).toBe(48);
  expect(matt.height).toBeLessThan(52);
  expect(matt.width + alla.width).toBeGreaterThan(330);
  await falt.click();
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

test('ett svar som hinner före läsningen av samtalet försvinner inte', async ({ page }) => {
  await loggaIn(page);
  // Samtalet läses vid öppningen, men på en trög uppkoppling kommer det fram efter svaret.
  let framme;
  const last = new Promise((klar) => (framme = klar));
  let forsta = true;
  await page.route(/\/rest\/v1\/samtal\?.*trad=eq/, async (route) => {
    if (!forsta || route.request().method() !== 'GET') return route.continue();
    forsta = false;
    const svar = await route.fetch();
    await last;
    await route.fulfill({ response: svar });
  });
  const lasning = page.waitForRequest(/\/rest\/v1\/samtal\?.*trad=eq/);
  await oppna(page);
  await lasning;
  await skriv(page, 'Hej');
  await expect(ruta(page).getByText('Ni har sålt för')).toBeVisible();
  await expect(ruta(page).getByRole('region', { name: 'Fråga vidare' })).toBeVisible();
  const kom = page.waitForResponse(/\/rest\/v1\/samtal\?.*trad=eq/);
  framme();
  await (await kom).finished();
  await page.waitForTimeout(500);
  await expect(ruta(page).getByText('Ni har sålt för')).toBeVisible();
  await expect(ruta(page).getByRole('region', { name: 'Fråga vidare' })).toBeVisible();
});

test('utan inloggning svarar ingenting', async ({ request }) => {
  expect((await request.post('/api/jarvis', { data: {} })).status()).toBe(401);
});

test('under svaret: fyra följdfrågor på det, och fyra om något annat', async ({ page, request }) => {
  const epost = await loggaIn(page);
  await request.post(`http://localhost:54999/fyll/${epost}`);
  await page.goto('/kapital');
  await oppna(page);
  await expect(ruta(page).getByRole('region', { name: 'Förslag' }).getByRole('button')).toHaveCount(4);
  const unik = `Hur ser trenden ut i bolaget? ${randomUUID()}`;
  await skriv(page, unik);
  const foljd = ruta(page).getByRole('region', { name: 'Fråga vidare' });
  const annat = ruta(page).getByRole('region', { name: 'Något annat' });
  // Det påhittade beloppet i den tredje följdfrågan har tagits bort.
  await expect(foljd.getByRole('button')).toHaveText(['Varför vände marginalen?', 'Vad kan vi göra åt den?', 'Hur säker är siffran?', 'Hur såg det ut i våras?']);
  await expect(annat.getByRole('button')).toHaveCount(4);
  await expect(annat.getByText(/bolaget|målet|leadkälla/)).toHaveCount(0);
  // Förslagen knuffar inte ut frågan de hör till.
  await expect(ruta(page).getByText(unik)).toBeInViewport();
  await bild(page, 'foljdfragor');

  const fick = await (await request.get(`http://localhost:54999/jarvis/${encodeURIComponent(`förslag:${unik}`)}`)).json();
  expect(fick.model).toBe('claude-haiku-5-5');
  expect(fick.messages[0].content).toContain('Ni har sålt för (ett belopp)');
  expect(JSON.stringify(fick.messages).replace(/[\s\u00a0]/g, '')).not.toMatch(/300000|\{\{/);

  // De är sparade med svaret, och en fråga som ställts föreslås inte igen.
  await page.reload();
  await oppna(page);
  await foljd.getByRole('button', { name: 'Varför vände marginalen?' }).click();
  await expect(ruta(page).getByText('Ni har sålt för')).toHaveCount(2);
  await expect(foljd.getByRole('button')).toHaveText(['Vad kan vi göra åt den?', 'Hur säker är siffran?', 'Hur såg det ut i våras?', 'Vad händer om det fortsätter?']);

  // Går förslagen inte att skriva står svaret kvar, och de allmänna finns ändå.
  await skriv(page, 'Hur går det utan förslag?');
  await expect(ruta(page).getByText('Ni har sålt för')).toHaveCount(3);
  await expect(annat.getByRole('button')).toHaveCount(4);
  await expect(foljd).toHaveCount(0);
  await expect(ruta(page).getByRole('alert')).toHaveCount(0);
});
