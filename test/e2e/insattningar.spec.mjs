import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const ark = (page, rubrik) =>
  page.locator('.k-sheet').filter({ has: page.getByRole('heading', { name: rubrik, exact: true }) });
const dag = (d) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' });
const idag = dag(new Date());
/** Den 15:e i månaden `n` månader bakåt. */
const manad = (n) => dag(new Date(Date.UTC(Number(idag.slice(0, 4)), Number(idag.slice(5, 7)) - 1 - n, 15, 12)));
/** Skärmbild när allt har stannat, med ett andra kort längre ner. */
async function bild(page, namn) {
  if (!process.env.BILD) return;
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${process.env.BILD}/${namn}.png` });
  await page.mouse.move(200, 500);
  await page.mouse.wheel(0, 620);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${process.env.BILD}/${namn}-2.png` });
}

/** Ett konto. Med `rattad` är cashen inskriven som noll, annars räknas den ut. */
async function start(page, rattad = true) {
  await page.goto('/login');
  await page.fill('input[type=email]', `${randomUUID()}@example.com`);
  await page.fill('input[type=password]', 'hemligt');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.waitForURL('/');
  await page.goto('/kapital?vy=konton');
  await page.getByRole('button', { name: 'Lägg till första banken' }).click();
  await ark(page, 'Ny bank').getByLabel('Bankens namn').fill('Testbanken');
  await ark(page, 'Ny bank').getByRole('button', { name: 'Spara bank' }).click();
  await page.getByRole('button', { name: 'Nytt konto hos Testbanken' }).click();
  await ark(page, 'Nytt konto').getByLabel('Kontots namn').fill('Mitt ISK');
  if (rattad) {
    await ark(page, 'Nytt konto').getByRole('button', { name: 'Det finns redan pengar där' }).click();
    await ark(page, 'Nytt konto').getByLabel('Cash enligt banken').fill('0');
  }
  await ark(page, 'Nytt konto').getByRole('button', { name: 'Skapa konto' }).click();
  await expect(page.getByRole('button', { name: /^Mitt ISK/ })).toContainText(rattad ? /cash 0\skr per/ : /cash 0\skr/);
}

test('en insättning når cashen, köpet drar av den, och allt går att ångra', async ({ page }) => {
  test.setTimeout(60_000);
  await start(page);
  const konto = page.getByRole('button', { name: /^Mitt ISK/ });

  // Tre insättningar i ett svep. De gamla är redan med i den inskrivna cashen.
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  const a = ark(page, 'Ny insättning');
  await a.getByLabel('Belopp, kr').fill('10 000');
  await a.getByLabel('Datum').fill(manad(2));
  await expect(a.getByText(/Cashen på Mitt ISK ändras inte/)).toBeVisible();
  await a.getByRole('button', { name: 'Spara och lägg in en till' }).click();
  await expect(a.getByText('Raden är sparad. Välj dag för nästa.')).toBeVisible();
  await expect(a.getByRole('button', { name: 'Spara', exact: true })).toBeDisabled();
  await a.getByLabel('Datum').fill(manad(1));
  await a.getByRole('button', { name: 'Spara och lägg in en till' }).click();
  await expect(a.getByText('2 rader är sparade. Välj dag för nästa.')).toBeVisible();
  await a.getByLabel('Datum').fill(idag);
  await expect(a.getByText(/0\skr blir 10\s000\skr/)).toBeVisible();
  await bild(page, 'insattning-ark');
  await a.getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(konto).toContainText(/cash 10\s000\skr, räknat från 0\skr/);
  await expect(page.getByText(/20\s000\skr av det syns varken som innehav eller cash/)).toBeVisible();

  // De två första månaderna köptes det för. Innehavet låg redan där.
  await page.getByRole('tab', { name: 'Portfölj' }).click();
  await page.getByRole('button', { name: 'Lägg till första innehavet' }).click();
  const nytt = ark(page, 'Nytt innehav');
  const fyll = async (namn, antal, gav, svar) => {
    await nytt.getByPlaceholder('Investor B').fill(namn);
    await nytt.getByPlaceholder('120', { exact: true }).fill(antal);
    await nytt.getByPlaceholder('248,50').fill(gav);
    await nytt.getByLabel('Konto', { exact: true }).selectOption({ label: 'Testbanken · Mitt ISK' });
    await expect(nytt.getByText('Säg om innehavet är köpt för cashen på kontot.')).toBeVisible();
    await nytt.getByLabel('Hur kom det dit?').selectOption(svar);
  };
  await fyll('Gamla fonden', '200', '100', 'fanns');
  await nytt.getByPlaceholder('271,00').fill('110');
  await nytt.getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(page.getByText(/^32\s000\skr$/)).toBeVisible();
  await expect(page.getByText('Vinst på insatta pengar')).toBeVisible();
  await expect(page.getByText('+6,7 %')).toBeVisible();

  // Ett nytt köp: cashen minskar, totalen står still.
  await page.getByRole('button', { name: 'Lägg till innehav' }).click();
  await fyll('Nya fonden', '40', '100', 'cash');
  await expect(nytt.getByText(/10\s000\skr blir 6\s000\skr/)).toBeVisible();
  await nytt.getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Nya fonden/ })).toBeVisible();
  await expect(page.getByText(/^32\s000\skr$/)).toBeVisible();
  await expect(page.getByText(/Varav cash 6\s000\skr/)).toBeVisible();

  // Köp mer: antalet räknas på kursen tills man skriver det själv.
  await page.getByRole('button', { name: /^Gamla fonden/ }).click();
  await ark(page, 'Ändra innehav').getByRole('button', { name: 'Köp mer' }).click();
  const kop = ark(page, 'Köp Gamla fonden');
  await kop.getByLabel('Belopp, kr').fill('2 200');
  await expect(kop.getByLabel('Antal')).toHaveValue('20');
  await expect(kop.getByText(/från 200 till 220 andelar, med GAV 100,91 SEK/)).toBeVisible();
  await expect(kop.getByText(/6\s000\skr blir 3\s800\skr/)).toBeVisible();
  await bild(page, 'kop-ark');
  await kop.getByRole('button', { name: 'Bokför köpet' }).click();
  await expect(page.getByRole('button', { name: /^Gamla fonden/ })).toContainText('220 ×');

  // Sälj mer än som finns går inte, sälj allt gör det.
  await page.getByRole('button', { name: /^Nya fonden/ }).click();
  await ark(page, 'Ändra innehav').getByRole('button', { name: 'Sälj', exact: true }).click();
  const salj = ark(page, 'Sälj Nya fonden');
  await salj.getByLabel('Belopp, kr').fill('5000');
  await salj.getByLabel('Antal').fill('41');
  await expect(salj.getByText('Du har bara 40 att sälja.')).toBeVisible();
  await salj.getByRole('button', { name: 'Sälj allt' }).click();
  await expect(salj.getByText(/Hela innehavet säljs, med vinsten 1\s000\skr/)).toBeVisible();
  await salj.getByRole('button', { name: 'Bokför försäljningen' }).click();
  await expect(page.getByRole('button', { name: /^Nya fonden/ })).toHaveCount(0);
  await expect(page.getByText(/Varav cash 8\s800\skr/)).toBeVisible();

  await page.getByRole('tab', { name: 'Konton' }).click();
  await expect(page.getByText('Vinst på sålt')).toBeVisible();
  await bild(page, 'konton-allt');

  // Ångra köpet: både antalet och cashen går tillbaka.
  await page.getByRole('button', { name: 'Visa alla 6' }).click();
  const rad = page.getByRole('listitem').filter({ hasText: /^Köp: Gamla fonden/ });
  await rad.getByRole('button', { name: /^Ta bort köp/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ta bort', exact: true }).click();
  await expect(rad).toHaveCount(0);
  await expect(konto).toContainText(/cash 11\s000\skr/);
  await page.reload();
  await page.getByRole('tab', { name: 'Portfölj' }).click();
  await expect(page.getByRole('button', { name: /^Gamla fonden/ })).toContainText('200 × 100 SEK');
});

test('ett byte av kontots namn nollar inte det som hänt sedan cashen skrevs in', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await ark(page, 'Ny insättning').getByLabel('Belopp, kr').fill('500');
  await ark(page, 'Ny insättning').getByRole('button', { name: 'Spara', exact: true }).click();
  await page.getByRole('button', { name: /^Mitt ISK/ }).click();
  const a = ark(page, 'Ändra konto');
  await expect(a.getByText(/Cash 500\skr, räknat från 0\skr/)).toBeVisible();
  await a.getByLabel('Kontots namn').fill('Nytt namn');
  await a.getByRole('button', { name: 'Spara konto' }).click();
  const konto = page.getByRole('button', { name: /^Nytt namn/ });
  await expect(konto).toContainText(/cash 500\skr, räknat från 0\skr/);

  // Rättas beloppet är det rättningen som gäller, inte rättningen plus insättningen.
  await konto.click();
  await a.getByRole('button', { name: 'Rätta mot banken' }).click();
  await expect(a.getByLabel('Cash enligt banken')).toHaveValue('500');
  await a.getByLabel('Cash enligt banken').fill('0');
  await a.getByRole('button', { name: 'Spara konto' }).click();
  await expect(konto).toContainText(/cash 0\skr per/);

  await page.getByRole('button', { name: /^Sätt in 500\skr igen/ }).click();
  await expect(ark(page, 'Ny insättning').getByLabel('Belopp, kr')).toHaveValue('500');
  await expect(ark(page, 'Ny insättning').getByText(/0\skr blir 500\skr/)).toBeVisible();
});

test('saknade insättningar pekas ut, och går att lägga in som en klumpsumma', async ({ page }) => {
  await start(page);
  await page.getByRole('tab', { name: 'Portfölj' }).click();
  await page.getByRole('button', { name: 'Lägg till första innehavet' }).click();
  const nytt = ark(page, 'Nytt innehav');
  await nytt.getByPlaceholder('Investor B').fill('Fonden');
  await nytt.getByPlaceholder('120', { exact: true }).fill('10');
  await nytt.getByPlaceholder('248,50').fill('1000');
  await nytt.getByLabel('Konto', { exact: true }).selectOption({ label: 'Testbanken · Mitt ISK' });
  await nytt.getByRole('button', { name: 'Spara', exact: true }).click();
  await page.getByRole('tab', { name: 'Konton' }).click();
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  const a = ark(page, 'Ny insättning');
  await a.getByLabel('Belopp, kr').fill('4000');
  await a.getByLabel('Datum').fill(manad(1));
  await a.getByRole('button', { name: 'Spara', exact: true }).click();
  await page.getByRole('button', { name: /^Lägg in 6\s000\skr som tidigare insatt/ }).click();
  await expect(a.getByLabel('Belopp, kr')).toHaveValue('6000');
  // Dagen är okänd, så den fylls inte i.
  await expect(a.getByLabel('Datum')).toHaveValue('');
  await a.getByLabel('Datum').fill(manad(3));
  await a.getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(page.getByText(/10\s000\skr insatt är värt 10\s000\skr/)).toBeVisible();
});

test('cashen räknas ut av insättningar och köp utan att något skrivs in', async ({ page }) => {
  await start(page, false);
  const konto = page.getByRole('button', { name: /^Mitt ISK/ });
  const nytt = ark(page, 'Nytt innehav');
  const fyll = async (namn, antal, gav) => {
    await nytt.getByPlaceholder('Investor B').fill(namn);
    await nytt.getByPlaceholder('120', { exact: true }).fill(antal);
    await nytt.getByPlaceholder('248,50').fill(gav);
    await nytt.getByLabel('Konto', { exact: true }).selectOption({ label: 'Testbanken · Mitt ISK' });
  };

  // Ett innehav utan insättning: det sägs vad som fattas, aldrig minus.
  await page.getByRole('tab', { name: 'Portfölj' }).click();
  await page.getByRole('button', { name: 'Lägg till första innehavet' }).click();
  await fyll('Gamla fonden', '10', '500');
  await nytt.getByRole('button', { name: 'Spara', exact: true }).click();
  await page.getByRole('tab', { name: 'Konton' }).click();
  await expect(konto).toContainText(/insättningar på 5\s000\skr saknas/);
  await page.getByRole('button', { name: /^Lägg in 5\s000\skr som tidigare insatt/ }).click();
  const a = ark(page, 'Ny insättning');
  await expect(a.getByLabel('Konto', { exact: true })).not.toHaveValue('');
  await a.getByLabel('Belopp, kr').fill('35 000');
  await a.getByLabel('Datum').fill(manad(1));
  await expect(a.getByText(/Cash på Mitt ISK blir 30\s000\skr/)).toBeVisible();
  await a.getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(konto).toContainText(/cash 30\s000\skr/);
  await bild(page, 'cash-uträknad');

  // Ett köp drar antal gånger GAV, utan fråga om varifrån pengarna kom.
  await page.getByRole('tab', { name: 'Portfölj' }).click();
  await page.getByRole('button', { name: 'Lägg till innehav' }).click();
  await fyll('Nya fonden', '80', '250,50');
  await expect(nytt.getByLabel('Hur kom det dit?')).toHaveCount(0);
  await expect(nytt.getByText(/30\s000\skr blir 9\s960\skr/)).toBeVisible();
  await nytt.getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(page.getByText(/Varav cash 9\s960\skr/)).toBeVisible();

  // Sälj det som aldrig bokfördes som köp: hela beloppet når kontot, en gång.
  await page.getByRole('button', { name: /^Gamla fonden/ }).click();
  await ark(page, 'Ändra innehav').getByRole('button', { name: 'Sälj', exact: true }).click();
  const salj = ark(page, 'Sälj Gamla fonden');
  await salj.getByRole('button', { name: 'Sälj allt' }).click();
  await salj.getByLabel('Belopp, kr').fill('6 000');
  await expect(salj.getByText(/9\s960\skr blir 15\s960\skr/)).toBeVisible();
  await salj.getByRole('button', { name: 'Bokför försäljningen' }).click();
  await expect(page.getByText(/Varav cash 15\s960\skr/)).toBeVisible();

  await page.getByRole('tab', { name: 'Konton' }).click();
  await konto.click();
  await expect(ark(page, 'Ändra konto').getByText(/Cash 15\s960\skr, uträknat av det du satt in/)).toBeVisible();
  await expect(ark(page, 'Ändra konto').getByLabel('Cash enligt banken')).toHaveCount(0);
  await bild(page, 'cash-konto');
});
