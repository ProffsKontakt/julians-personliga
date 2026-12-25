import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const DB = 'http://localhost:54999';
async function loggaIn(page) {
  const mejl = `${randomUUID()}@example.com`;
  await page.goto('/login');
  await page.fill('input[type=email]', mejl);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.waitForURL('/');
  return mejl;
}
const bild = async (page, namn) => {
  if (!process.env.BILD) return;
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${process.env.BILD}/${namn}.png`, fullPage: true });
};

// Låtsasmodellen vet inte vilket konto som frågar, så en tystad sökning gäller alla. Därför körs testerna här
// ett i taget, och tystnaden bryts efteråt.
test.describe.configure({ mode: 'default' });
test.afterEach(({ request }) => request.delete(`${DB}/tyst/nyheterna`));

test('det simulerade kontot: start, beslut, köp till nästa öppning och försäljning', async ({ page, request }) => {
  test.slow();
  const mejl = await loggaIn(page);
  await page.goto('/kapital/tips');
  await expect(page.getByText(/Listorna inlästa/).first()).toBeVisible();
  await page.goto('/kapital');
  await page.getByRole('link', { name: /^Algoritmen/ }).click();
  await bild(page, 'algoritm-start');
  await page.getByRole('button', { name: 'Starta kontot' }).click();
  await expect(page.getByText('Ingen är körd än.')).toBeVisible();

  await page.getByRole('button', { name: 'Kör en omgång nu' }).click();
  await expect(page.getByText(/^Steg \d av 2/)).toBeVisible();
  await expect(page.getByText('Beställt')).toHaveCount(2, { timeout: 30_000 });
  // Koden fällde köpet utan källa och pappret som inte finns.
  await expect(page.getByText('Bitcoin: Tesen saknade källa.')).toBeVisible();
  await expect(page.getByText(/123456789: Finns inte/)).toBeVisible();
  // En till samma dag går inte.
  await page.getByRole('button', { name: 'Kör en omgång nu' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'redan körd' })).toBeVisible();

  const { omgangar, betyg, bredd } = await (await request.get(`${DB}/algoritm/${encodeURIComponent(mejl)}`)).json();
  const { underlag } = omgangar[0];
  expect(underlag).toContain('id BTC · Bitcoin\n');
  expect(underlag).toContain('RSI 14');
  // Den som beslutar ser källans egna ord, och varje steg har sin kostnad.
  expect(underlag).toContain('Källans ord: ');
  const { kostnader } = omgangar[0].innehall;
  expect(kostnader.map((k) => k.steg)).toEqual(expect.arrayContaining(['Nyheterna', 'Bolagen 1', 'Beslutet']));
  expect([...new Set(kostnader.map((k) => (k.steg === 'Beslutet' ? 'beslut' : 'sök') + k.modell))].sort()).toEqual(['beslutclaude-opus-5-6', 'sökclaude-haiku-5-5']);
  expect(Math.abs(kostnader.reduce((a, k) => a + k.kostnad, 0) - omgangar[0].kostnad)).toBeLessThan(0.0002);

  // Den breda granskningen gick före: tre svar per aktie, och bara de högsta gick vidare.
  expect(bredd).toHaveLength(1);
  expect(bredd[0]).toMatchObject({ status: 'klar', modell: 'claude-haiku-5-5' });
  expect(bredd[0].rader).toHaveLength(29);
  expect(bredd[0].rader.every((r) => r[2].length === 3)).toBe(true);
  expect(bredd[0].kostnad).toBeGreaterThan(0);
  expect(omgangar[0].innehall.bredd).toBe(29);
  expect(underlag).toContain('betygsatte 29 aktier');
  expect([...underlag.matchAll(/^- id (\d+) · .* poäng/gm)].map((m) => m[1])).toEqual(['5000', '5001', '5002', '5003', '5004']);
  const { fick, system } = (await (await request.get(`${DB}/breda`)).json())[0];
  expect(fick).toContain('Bolag 1 vinner stor order');
  expect(fick).not.toContain('OMXS30');
  // Poängen är det betygen jämförs med, och får därför inte synas.
  expect(fick).not.toMatch(/poäng/);
  expect(system).toContain('Inga betyg är gamla nog');

  // Alla aktier i listan fick betyg, utom den modellen glömde. Det påhittade pappret sparades inte.
  expect(betyg.length).toBeGreaterThan(0);
  expect(betyg.map((b) => b.papper)).not.toContain('123456789');
  expect(omgangar[0].innehall.utanBetyg).toHaveLength(1);
  expect(omgangar[0].innehall.aktietak.tak).toBe(0.2);
  expect(underlag).toContain('# Ditt facit\nInga betyg är gamla nog');

  await page.reload();
  await expect(page.getByText(/^Köpt /)).toHaveCount(2);
  await expect(page.getByText('Efter sökningarna', { exact: true })).toBeVisible();
  await expect(page.getByText('Valde ur de högst betygsatta av 29 aktier.')).toBeVisible();
  await expect(page.getByText(/^Nej, \d av 5 krav är uppfyllda$/)).toBeVisible();
  await page.getByText(/^Visa betygen från/).click();
  await expect(page.getByText('70 %', { exact: true })).toBeVisible();
  await expect(page.getByText('iShares Core MSCI World').first()).toBeVisible();
  await page.getByText('Visa vad som kostade').click();
  await expect(page.getByRole('listitem').filter({ hasText: /^Beslutet/ })).toContainText('läste');
  await page.getByRole('listitem').filter({ hasText: /^Nyheterna/ }).scrollIntoViewIfNeeded();
  await bild(page, 'algoritm-kostnad');
  await page.getByText('Visa skälen').first().click();
  await expect(page.getByText('Om ordrarna krymper i nästa rapport.').first()).toBeVisible();
  await bild(page, 'algoritm');

  // Utan källor i nyhetssökningen köps ingen aktie, men en försäljning går fram.
  await request.post(`${DB}/tyst/nyheterna`);
  await page.getByRole('button', { name: 'Kör en omgång nu' }).click();
  await expect(page.getByText(/^Säljs vid nästa öppning/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Sökningen gav inget underlag: nyheterna\./)).toBeVisible();
  await expect(page.getByText('Sökningar som inte gav något: nyheterna.')).toBeVisible();
  await request.get(`${DB}/algoritm/${encodeURIComponent(mejl)}`);
  await page.getByRole('tab', { name: 'Pausad' }).click();
  await expect(page.getByRole('heading', { name: 'Avslutade affärer' })).toBeVisible();
  await expect(page.getByText(/Tesen har slagit in/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Pausad' })).toHaveAttribute('aria-selected', 'true');

  // Nästa omgång stämmer av den sålda affären, och den utan nyheter gav inga betyg.
  await page.getByRole('button', { name: 'Kör en omgång nu' }).click();
  await expect(page.getByText('Slog teserna in?')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Köp först när ordrarna är bekräftade.')).toBeVisible();
  const sist = await (await request.get(`${DB}/algoritm/${encodeURIComponent(mejl)}`)).json();
  expect(sist.facit).toHaveLength(1);
  expect(sist.betyg).toHaveLength(betyg.length);
  expect(sist.betyg.every((b) => b.utfall_7 !== null)).toBe(true);
  if (process.env.BILD) await page.setViewportSize({ width: 393, height: 4200 });
  await bild(page, 'algoritm-larande');
});

test('betygen mäts mot index och mot poängen utan AI, och taket följer med', async ({ page, request }) => {
  const mejl = await loggaIn(page);
  await page.goto('/kapital/algoritm');
  await page.getByRole('button', { name: 'Starta kontot' }).click();
  await expect(page.getByText(/^Inga betyg är satta än/)).toBeVisible();
  await expect(page.getByText('De börjar handla efter första omgången med betyg.')).toBeVisible();
  await request.post(`${DB}/larande/${encodeURIComponent(mejl)}`);
  await page.reload();
  await expect(page.getByText('Modellens tre högsta')).toBeVisible();
  await expect(page.getByText(/^Ingen är gjord än/)).toBeVisible();
  await expect(page.getByText(/^50 betyg i 5 skilda perioder/)).toBeVisible();
  await expect(page.getByText(/^Den trodde på/)).toBeVisible();
  await expect(page.getByText('Högst 10 % i en aktie just nu.')).toBeVisible();
  // De andra kontona handlar på de breda betygen, och sådana finns inte här.
  await expect(page.getByText('Efter sökningarna', { exact: true })).toBeVisible();
  await expect(page.getByText('Slumpen', { exact: true })).toHaveCount(0);
  await page.getByText(/^Visa betygen från/).click();
  if (process.env.BILD) await page.setViewportSize({ width: 393, height: 3300 });
  await bild(page, 'algoritm-betyg');
  await page.getByRole('tab', { name: 'Tolv veckor' }).click();
  // De här utfallen fanns inte: servern mätte dem nyss. Tre omgångar inom samma tolv veckor är ett enda försök.
  await expect(page.getByText(/^30 betyg i 1 period\./)).toBeVisible();
});

test('den breda granskningen mäts för sig, och en död granskning stoppar inte omgången', async ({ page, request }) => {
  test.slow();
  const mejl = await loggaIn(page);
  await page.goto('/kapital/tips');
  await expect(page.getByText(/Listorna inlästa/).first()).toBeVisible();
  await page.goto('/kapital/algoritm');
  await page.getByRole('button', { name: 'Starta kontot' }).click();
  await request.post(`${DB}/bredd/${encodeURIComponent(mejl)}`);
  await page.reload();
  await expect(page.getByText('Modellens tjugo högsta')).toBeVisible();
  await expect(page.getByText(/^81 betyg i 3 skilda perioder/)).toBeVisible();
  await page.getByText(/^Visa de 20 högsta av 28/).click();
  await expect(page.getByText('68 till 72')).toBeVisible();
  for (const namn of ['Breda betyg, snabb', 'Slumpen']) await expect(page.getByText(namn, { exact: true })).toBeVisible();
  if (process.env.BILD) await page.setViewportSize({ width: 393, height: 3600 });
  await bild(page, 'algoritm-bredd');

  await request.post(`${DB}/breddfel/${encodeURIComponent(mejl)}`);
  await page.getByRole('button', { name: 'Kör en omgång nu' }).click();
  await expect(page.getByText(/^Den breda granskningen saknades/)).toBeVisible({ timeout: 30_000 });
  const { omgangar } = await (await request.get(`${DB}/algoritm/${encodeURIComponent(mejl)}`)).json();
  expect(omgangar[0].innehall.bredd).toBeNull();
});

test('strukna köp står kvar med sitt skäl men räknas inte som köpta', async ({ page, request }) => {
  test.slow();
  const mejl = await loggaIn(page);
  await page.goto('/kapital/tips');
  await expect(page.getByText(/Listorna inlästa/).first()).toBeVisible();
  await page.goto('/kapital/algoritm');
  await page.getByRole('button', { name: 'Starta kontot' }).click();
  await page.getByRole('button', { name: 'Kör en omgång nu' }).click();
  await expect(page.getByText('Beställt')).toHaveCount(2, { timeout: 20_000 });
  await request.post(`${DB}/stryk/${encodeURIComponent(mejl)}`);
  await page.reload();
  await expect(page.getByRole('heading', { name: /Köpte inget/ })).toBeVisible();
  await expect(page.getByText(/: Nyhetssökningen var trasig\./)).toHaveCount(2);
  await expect(page.getByText('Beställt')).toHaveCount(0);
  // Samma papper går att köpa igen.
  await page.getByRole('button', { name: 'Kör en omgång nu' }).click();
  await expect(page.getByRole('heading', { name: /Köpte .+, .+/ })).toBeVisible({ timeout: 20_000 });
});

test('en automatisk omgång händer bara när kontot är startat och inte pausat', async ({ page, request }) => {
  for (const vag of ['omgang', 'bredd']) expect((await request.post(`/api/kapital/algoritm/${vag}`, { data: { auto: true } })).status()).toBe(401);
  await loggaIn(page);
  const skicka = (vag, kropp) =>
    page.evaluate(async ([v, k]) => (await fetch(v, { method: 'POST', body: JSON.stringify(k) })).json(), [vag, kropp]);
  expect(await skicka('/api/kapital/algoritm', { gor: 'las' })).toBeNull();
  expect(await skicka('/api/kapital/algoritm/omgang', { auto: true })).toEqual({ kord: false });
  const svar = await skicka('/api/kapital/algoritm', { gor: 'starta', takt: 1 });
  expect(svar.konto).toMatchObject({ start: 2000, takt: 1, pausad: false });
  await skicka('/api/kapital/algoritm', { gor: 'andra', pausad: true });
  expect(await skicka('/api/kapital/algoritm/bredd', { auto: true })).toEqual({ kord: false });
  expect(await skicka('/api/kapital/algoritm/omgang', { auto: true })).toEqual({ kord: false });
});
