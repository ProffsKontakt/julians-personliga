import type { Slag } from '../marknad/papper';

/** Pappret bland sina likar: median för varje nyckeltal, och de med högst poäng. */
export interface Grupp {
  slag: Slag;
  namn: string;
  antal: number;
  median: Record<string, number>;
  poang: number | null;
  delar: Record<string, number>;
  /** Fondlistans tal. De är säkrare än de på fondens egen sida, där avgiften ibland saknas. */
  tal: Record<string, number>;
  toppen: { id: string; namn: string; poang: number; avgift?: number }[];
}

interface Rad {
  id: string;
  namn: string;
  poang: number | null;
  delar: Record<string, number>;
  tal: Record<string, number>;
}

/** Så många likar krävs för att en median ska säga något. */
const MINST = 8;

function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function gruppen(slag: Slag, namn: string, id: string, rader: Rad[]): Grupp | null {
  const jag = rader.find((r) => r.id === id);
  if (!jag) return null;
  const varden: Record<string, number[]> = {};
  for (const r of rader) {
    for (const [k, v] of Object.entries(r.tal)) {
      // En förlust har inget meningsfullt P/E, och skulle dra ner medianen som om den vore billig.
      if ((k === 'pe' || k === 'evebit') && v <= 0) continue;
      (varden[k] ??= []).push(v);
    }
  }
  return {
    slag,
    namn,
    antal: rader.length,
    median: Object.fromEntries(Object.entries(varden).flatMap(([k, v]) => (v.length >= MINST ? [[k, median(v)]] : []))),
    poang: jag.poang,
    delar: jag.delar,
    tal: jag.tal,
    toppen: rader
      .flatMap((r) => (r.poang !== null && r.id !== id ? [{ id: r.id, namn: r.namn, poang: r.poang, ...(r.tal.avgift === undefined ? {} : { avgift: r.tal.avgift }) }] : []))
      .sort((a, b) => b.poang - a.poang)
      .slice(0, 5),
  };
}
