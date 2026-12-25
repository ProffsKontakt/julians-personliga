import type { Exposure } from './analytics';
import type { Fondinnehav } from './fonder/tolka';
import type { Kurs, Vardepapper } from './kurstolk';
import type { Holding } from './types';

/** Svaret från /api/fonder/innehav. */
export interface Innehavssvar {
  fonder: Record<string, Fondinnehav | null>;
  aktier: Record<string, { land: string | null; sektor: string | null } | null>;
  /** ISIN vars källa inte svarade. */
  fel: string[];
}

/** Det senaste svaret, som telefonen sparar. */
export interface SparatSvar extends Pick<Innehavssvar, 'fonder' | 'aktier'> {
  hamtat: number;
}

type Fraga = { fonder: string[]; aktier: string[] };

const valj = <T,>(alla: Record<string, T>, isin: string[]): Record<string, T> =>
  Object.fromEntries(isin.flatMap((i) => (i in alla ? [[i, alla[i]]] : [])));

/** Det sparade svaret, om det täcker varje innehav. Annars null, aldrig en halv bild. */
export function tackning(sparat: SparatSvar | null, f: Fraga): Innehavssvar | null {
  const { fonder = {}, aktier = {} } = sparat ?? {};
  if (!f.fonder.every((i) => i in fonder) || !f.aktier.every((i) => i in aktier)) return null;
  return { fonder: valj(fonder, f.fonder), aktier: valj(aktier, f.aktier), fel: [] };
}

/** Nytt svar över sparat. En källa som inte svarade skriver inte över det som fanns. */
export function slaIhop(
  sparat: SparatSvar | null,
  nytt: Innehavssvar,
  f: Fraga,
  nu: number,
): { visa: Innehavssvar; spara: SparatSvar } {
  const del = <T,>(isin: string[], nya: Record<string, T>, gamla: Record<string, T> = {}) => ({
    ...valj(gamla, isin),
    ...valj(nya, isin.filter((i) => !nytt.fel.includes(i))),
  });
  const fonder = del(f.fonder, nytt.fonder, sparat?.fonder);
  const aktier = del(f.aktier, nytt.aktier, sparat?.aktier);
  const fel = nytt.fel.filter((i) => !(i in fonder) && !(i in aktier));
  // Svarade inte alla källor frågar appen igen nästa gång.
  const hamtat = nytt.fel.length > 0 ? 0 : nu;
  return { visa: { fonder, aktier, fel }, spara: { fonder, aktier, hamtat } };
}

export interface Genomlysning {
  sektorer: Exposure[];
  lander: Exposure[];
  /** Per bolag, över alla fonder och direktägda aktier. En undre gräns. */
  bolag: Exposure[];
  /** Innehav som helt eller delvis saknas i bilden, med skälet. */
  luckor: { namn: string; skal: string }[];
  kallor: { namn: string; kalla: Fondinnehav['kalla']; datum: string }[];
}

export const OKANT = 'Okänt';
const SIST = ['Övriga länder', 'Kassa och övrigt', OKANT];

/** Så att fonderna går att skilja åt på en telefonrad. */
export const kortnamn = (namn: string) =>
  namn
    .replace(/^Danske Invest (Allocation |SICAV )?/, 'Danske ')
    .replace(/^Swedbank Robur /, 'Robur ')
    .replace(/,? (Class|klass) /, ' ');

export const arFond = (h: Holding) => h.kind === 'fond' || h.kind === 'etf';

/**
 * Portföljen genom fonderna: varje innehav vägs med sitt marknadsvärde. Det
 * källorna inte täcker hamnar i "Okänt", så att summan alltid är hela
 * portföljen och inget ser säkrare ut än det är.
 */
export function genomlysPortfolj(
  varden: { holding: Holding; marketValue: number }[],
  svar: Innehavssvar,
): Genomlysning {
  const total = varden.reduce((a, v) => a + v.marketValue, 0);
  const sektorer = new Map<string, number>();
  const lander = new Map<string, number>();
  const bolag = new Map<string, { namn: string; varde: number }>();
  const luckor: Genomlysning['luckor'] = [];
  const kallor = new Map<string, Genomlysning['kallor'][number]>();

  const plus = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  const fordela = (m: Map<string, number>, delar: Record<string, number>, varde: number) => {
    let kvar = 1;
    for (const [k, a] of Object.entries(delar)) {
      plus(m, k, a * varde);
      kvar -= a;
    }
    // Avrundning i källan kan ge någon tiondels promille för mycket.
    if (kvar > 0.0005) plus(m, OKANT, kvar * varde);
  };
  const plusBolag = (nyckel: string, namn: string, varde: number) => {
    const b = bolag.get(nyckel);
    if (b) b.varde += varde;
    else bolag.set(nyckel, { namn, varde });
  };

  for (const { holding: h, marketValue: v } of varden) {
    if (h.kind === 'krypto' || h.kind === 'ranta') {
      plus(sektorer, h.kind === 'krypto' ? 'Krypto' : 'Räntepapper', v);
      plus(lander, h.kind === 'krypto' ? 'Krypto' : OKANT, v);
      continue;
    }
    const fel = h.isin && svar.fel.includes(h.isin) ? 'källan svarade inte' : null;
    if (arFond(h)) {
      const f = h.isin ? svar.fonder[h.isin] : null;
      if (!f) {
        luckor.push({
          namn: h.name,
          skal: fel ?? (h.isin ? 'innehaven publiceras inte i en öppen källa' : 'inte kopplad till en fond'),
        });
      } else {
        kallor.set(h.isin!, { namn: h.name, kalla: f.kalla, datum: f.datum });
        for (const b of f.bolag) plusBolag(b.isin ?? b.namn, b.namn, b.andel * v);
      }
      fordela(sektorer, f?.sektorer ?? {}, v);
      fordela(lander, f?.lander ?? {}, v);
      continue;
    }
    plusBolag(h.isin ?? h.name, h.name, v);
    const a = h.isin ? svar.aktier[h.isin] : null;
    if (!a?.land || !a.sektor) {
      luckor.push({
        namn: h.name,
        skal: fel ?? (h.isin ? 'land eller sektor saknas i källan' : 'inte kopplad till ett bolag'),
      });
    }
    plus(sektorer, a?.sektor ?? OKANT, v);
    plus(lander, a?.land ?? OKANT, v);
  }

  const lista = (m: Iterable<[string, number]>): Exposure[] =>
    [...m]
      .map(([label, value]) => ({ label, value, share: total > 0 ? value / total : 0 }))
      .sort((a, b) => SIST.indexOf(a.label) - SIST.indexOf(b.label) || b.value - a.value);

  return {
    sektorer: lista(sektorer),
    lander: lista(lander),
    bolag: lista([...bolag.values()].map((b) => [b.namn, b.varde])),
    luckor,
    kallor: [...kallor.values()],
  };
}

const kursnyckel = (h: Holding) => `${h.isin ?? h.ticker}|${h.currency}`;

/** Det som går att hämta kurs för. Bara vad det är, aldrig hur mycket. */
export function papperslista(holdings: Holding[]): Vardepapper[] {
  const m = new Map<string, Vardepapper>();
  for (const h of holdings) {
    if (h.kind === 'krypto' || h.kind === 'ranta') continue;
    // En fonds ticker säger ingenting. Den måste kopplas.
    if (!h.isin && (h.kind === 'fond' || !h.ticker)) continue;
    m.set(kursnyckel(h), {
      nyckel: kursnyckel(h),
      ...(h.isin ? { isin: h.isin } : { ticker: h.ticker }),
      valuta: h.currency,
    });
  }
  return [...m.values()].sort((a, b) => a.nyckel.localeCompare(b.nyckel));
}

/**
 * Vilka innehav en ny kurs ska skrivas till. En kurs som är skriven för hand
 * senare än kursdagen får stå kvar, och en annan valuta rörs aldrig.
 */
export function nyaKurser(
  holdings: Holding[],
  kurser: Kurs[],
): { id: string; kurs: number; datum: string }[] {
  return holdings.flatMap((h) => {
    const k = kurser.find((x) => x.nyckel === kursnyckel(h));
    if (!k || k.valuta !== h.currency || h.kind === 'krypto' || h.kind === 'ranta') return [];
    const senast = h.lastPrice ? (h.lastPriceAt?.slice(0, 10) ?? '') : '';
    if (senast > k.datum || (senast === k.datum && h.lastPrice === k.kurs)) return [];
    return [{ id: h.id, kurs: k.kurs, datum: k.datum }];
  });
}

/**
 * Hur mycket av ett papper som redan ägs, direkt och genom fonderna. Det senare
 * är en undre gräns: alla fonder visar inte allt de äger.
 */
export function agande(
  varden: { holding: Holding; marketValue: number }[],
  svar: Innehavssvar | null,
  papper: { isin: string | null; namn: string },
): { direkt: number; fonder: number } {
  const namn = papper.namn.toLowerCase();
  let direkt = 0;
  let fonder = 0;
  for (const { holding: h, marketValue: v } of varden) {
    if (h.isin && papper.isin ? h.isin === papper.isin : h.name.toLowerCase() === namn) direkt += v;
    const f = h.isin ? svar?.fonder[h.isin] : null;
    if (f && papper.isin) fonder += v * f.bolag.reduce((a, b) => a + (b.isin === papper.isin ? b.andel : 0), 0);
  }
  return { direkt, fonder };
}

/** Dit man kommer för att läsa om ett eget innehav. Sidan slår upp vilket papper det är. */
export function analyslank(h: Holding): string {
  const q = new URLSearchParams({ sok: h.isin ?? h.ticker ?? h.name, valuta: h.currency });
  return `/kapital/analys?${q}`;
}
