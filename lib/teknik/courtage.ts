/**
 * Avanzas courtageklasser för svenska aktier, avlästa på kundsidan i december 2026.
 * Minimibeloppet avgör på små affärer, så kostnaden går inte att skriva som en enda procentsats.
 */
export const KLASSER = {
  mini: { namn: 'Mini', andel: 0.0025, minst: 1 },
  small: { namn: 'Small', andel: 0.0015, minst: 39 },
  medium: { namn: 'Medium', andel: 0.00069, minst: 69 },
  fast: { namn: 'Fast pris', andel: 0, minst: 99 },
} as const;
export type Klass = keyof typeof KLASSER;
export const KLASSNAMN = Object.keys(KLASSER) as Klass[];

export const courtaget = (k: Klass, belopp: number): number => Math.max(KLASSER[k].minst, belopp * KLASSER[k].andel);

/** Klassen med lägst courtage för en affär i den här storleken. */
export const billigast = (belopp: number): Klass =>
  KLASSNAMN.reduce((a, b) => (courtaget(b, belopp) < courtaget(a, belopp) ? b : a));

/**
 * Avgiften som andel av affären. Provningen räknar från 100, så värdet räknas om till
 * kronor med det belopp som sattes in från början. `spread` är en andel.
 */
export const klassavgift =
  (k: Klass, insats: number, spread: number) =>
  (varde: number): number => {
    const kronor = (varde / 100) * insats;
    return kronor > 0 ? Math.min(1, courtaget(k, kronor) / kronor + spread) : 1;
  };
