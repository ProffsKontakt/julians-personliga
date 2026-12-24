import type { Tips } from '../types';
import type { Papper } from './papper';

/** Det tipsen mäts mot: en bred global indexfond som vem som helst hade kunnat köpa i stället. */
export const INDEXFOND = { isin: 'SE0011527613', namn: 'Avanza Global' } as const;

export interface Utfall {
  /** Procent i kronor sedan tipset, utan utdelningar för aktier. */
  tips: number;
  /** Indexfonden samma tid. `null`: kursen saknas. */
  index: number | null;
  dagar: number;
}

/** Hur det gått sedan tipset. `null` när dagens kurs saknas: då visas det, inget gissas. */
export function utfall(
  t: Tips,
  nu: Pick<Papper, 'kurs' | 'kursdag'> | undefined,
  index: Pick<Papper, 'kurs'> | undefined,
  kurser: Record<string, number>,
): Utfall | null {
  const vaxel = kurser[t.valuta];
  if (!nu || !vaxel) return null;
  return {
    tips: ((nu.kurs * vaxel) / (t.kurs * t.vaxelkurs) - 1) * 100,
    index: index && t.indexKurs ? (index.kurs / t.indexKurs - 1) * 100 : null,
    dagar: Math.max(Math.round((Date.parse(nu.kursdag) - Date.parse(t.kursdag)) / 86_400_000), 0),
  };
}

/** Tips yngre än så säger bara hur börsen gick den veckan. */
export const MINST_DAGAR = 30;

/** Alla tips ihop, även de avfärdade: annars ser facit bättre ut än det är. */
export function traffbild(utfallen: (Utfall | null)[]) {
  const mogna = utfallen.filter((u): u is Utfall & { index: number } => u !== null && u.index !== null && u.dagar >= MINST_DAGAR);
  const snitt = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  return {
    antal: mogna.length,
    unga: utfallen.length - mogna.length,
    slog: mogna.filter((u) => u.tips > u.index).length,
    skillnad: mogna.length ? snitt(mogna.map((u) => u.tips - u.index)) : null,
  };
}
