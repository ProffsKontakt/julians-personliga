import type { FixedCost } from './types';

/** 'YYYY-MM' förskjuten ett antal månader. */
export function flyttaManad(manad: string, steg: number): string {
  const [ar, m] = manad.split('-').map(Number);
  const n = ar * 12 + (m - 1) + steg;
  return `${String(Math.floor(n / 12)).padStart(4, '0')}-${String((n % 12) + 1).padStart(2, '0')}`;
}

/** Rimlig månad. Webbläsare utan månadsväljare ger fri text, därav kollen. */
export function arManad(text: string): boolean {
  return /^2\d{3}-(0[1-9]|1[0-2])$/.test(text);
}

/** Gäller kostnaden den här månaden? */
export function galler(c: FixedCost, manad: string): boolean {
  if (!c.aterkommer) return c.manad === manad;
  return c.manad <= manad && (!c.slutar || manad <= c.slutar);
}

/**
 * En rad per månad som kostnaden belastat.
 *
 * I databasen är en återkommande kostnad EN rad, så att en ändrad hyra är en
 * ändring och inte tolv. Beräkningarna i `analytics.ts` räknar däremot månad
 * för månad, och får därför den utvecklade listan. Återkommande kostnader
 * utvecklas till och med `tillManad` — framtida månader har inget resultat.
 */
export function kostnaderPerManad(costs: FixedCost[], tillManad: string): FixedCost[] {
  return costs.flatMap((c) => {
    if (!c.aterkommer) return [c];
    const sista = c.slutar && c.slutar < tillManad ? c.slutar : tillManad;
    const rader: FixedCost[] = [];
    for (let m = c.manad; m <= sista; m = flyttaManad(m, 1)) rader.push({ ...c, manad: m });
    return rader;
  });
}

/**
 * Nytt belopp från och med en viss månad: den gamla raden avslutas månaden
 * före och en ny tar vid. Skrivs beloppet över i stället ändras resultatet
 * bakåt i tiden, för månader som redan är betalda.
 */
export function bytFran(gammal: FixedCost, ny: FixedCost, fran: string, nyttId: string): FixedCost[] {
  return [
    { ...gammal, manad: ny.manad, slutar: flyttaManad(fran, -1) },
    { ...ny, id: nyttId, manad: fran },
  ];
}
