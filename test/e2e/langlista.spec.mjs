import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

/* Infällningens lutning kastade en gång upp en lång lista över rubriken. */
for (const [namn, viewport] of [['telefon', { width: 393, height: 852 }], ['dator', { width: 1288, height: 1230 }]]) {
  test(`en lång lista ligger under rubriken medan den rullas in (${namn})`, async ({ page, request }) => {
    await page.setViewportSize(viewport);
    const email = `${randomUUID()}@example.com`;
    await page.goto('/login');
    await page.fill('input[type=email]', email);
    await page.fill('input[type=password]', 'hemligt');
    await page.getByRole('button', { name: 'Logga in' }).click();
    await page.waitForURL('/');
    await request.post(`http://localhost:54999/fyll/${email}`);
    await page.goto('/foretag');
    await page.getByRole('tab', { name: 'Affärer' }).click();
    await expect(page.getByText('300 vunna', { exact: true })).toBeVisible();

    const matt = await page.evaluate(async () => {
      const kort = document.querySelector('.pane:has(li:nth-child(6))');
      const rubrik = kort.previousElementSibling;
      // Tryck ned kortet så att bara överkanten syns, mitt i infällningen.
      rubrik.style.paddingTop = `${innerHeight - rubrik.getBoundingClientRect().bottom - 40}px`;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const k = kort.getBoundingClientRect();
      return {
        opacitet: Number(getComputedStyle(kort).opacity),
        avstand: k.top - rubrik.getBoundingClientRect().bottom,
        bredd: k.width - kort.offsetWidth,
      };
    });
    expect(matt.opacitet).toBeLessThan(1);
    expect(matt.avstand).toBeGreaterThanOrEqual(0);
    expect(matt.avstand).toBeLessThan(30);
    expect(Math.abs(matt.bredd)).toBeLessThan(1);
    if (process.env.BILD) {
      await page.reload();
      await page.getByRole('tab', { name: 'Affärer' }).click();
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${process.env.BILD}/${namn}.png` });
    }
  });
}
