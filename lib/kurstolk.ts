import type { Currency } from './types';
import { today } from './utils.ts';

/** Ett värdepapper att hämta kurs för. Aldrig antal eller belopp. */
export interface Vardepapper {
  /** Eget id, skickas tillbaka orört. */
  nyckel: string;
  isin?: string;
  ticker?: string;
  /** Saknas den väljs noteringen i kronor om det finns en. */
  valuta?: Currency;
}

export interface Kurs {
  nyckel: string;
  kurs: number;
  valuta: Currency;
  datum: string;
}

/** Kronor för en enhet, från Riksbanken eller från ECB när Riksbanken nekat. */
export interface Valutor {
  kurser: Record<Currency, number>;
  datum: string;
  kalla?: 'ECB';
}

export interface Kurssvar {
  kurser: Kurs[];
  /** Hittades inte i rätt valuta. `valutor` är vad det handlas i. */
  saknas: { nyckel: string; valutor: string[] }[];
  valutor: Valutor | null;
  /** Namnen på källor som inte svarade. */
  fel: string[];
}

export interface Notering {
  id: string;
  typ: 'aktie' | 'etf' | 'fond';
  titel: string;
  valuta: string;
}

export const VALUTOR: Currency[] = ['SEK', 'USD', 'EUR', 'NOK', 'DKK'];
const kand = (v: string): v is Currency => (VALUTOR as string[]).includes(v);

const TYP = { STOCK: 'aktie', EXCHANGE_TRADED_FUND: 'etf', FUND: 'fond' } as const;

/** Avanzas sökträffar. Kastar när formatet inte känns igen. */
export function tolkaNoteringar(svar: unknown): Notering[] {
  const hits = (svar as { hits?: unknown })?.hits;
  if (!Array.isArray(hits)) throw new Error('Okänt format från Avanzas sök.');
  return hits.flatMap((h) => {
    const typ = TYP[h?.type as keyof typeof TYP];
    return typ && /^\d+$/.test(h.orderBookId) && h.price?.currency
      ? [{ id: String(h.orderBookId), typ, titel: String(h.title), valuta: String(h.price.currency) }]
      : [];
  });
}

/** "INVE-B.ST" och "INVE B" är samma ticker. */
const normal = (t: string) =>
  t.toUpperCase().replace(/\.(ST|OL|CO|HE)$/, '').replace(/[-_.\s]+/g, ' ').trim();
const tickerUr = (titel: string) => normal(titel.match(/\(([^()]+)\)$/)?.[1] ?? titel);

/**
 * Samma aktie handlas ofta på flera börser i olika valutor. Fel notering ger
 * ett portföljvärde som är tio gånger för litet, så valutan måste stämma.
 * En sökning på ISIN ger bara rätt papper; en på ticker ger även liknande.
 */
export function valjNotering(
  alla: Notering[],
  v: Vardepapper,
): { vald: Notering & { valuta: Currency } } | { vald: null; valutor: string[] } {
  const ratt = v.isin ? alla : alla.filter((n) => n.typ !== 'fond' && tickerUr(n.titel) === normal(v.ticker ?? ''));
  const vald = v.valuta
    ? ratt.find((n) => n.valuta === v.valuta)
    : (ratt.find((n) => n.valuta === 'SEK') ?? ratt.find((n) => kand(n.valuta)));
  return vald && kand(vald.valuta)
    ? { vald: { ...vald, valuta: vald.valuta } }
    : { vald: null, valutor: [...new Set(ratt.map((n) => n.valuta))] };
}

/** Senaste avslut för en aktie eller ETF. Dagen räknas i svensk tid. */
export function tolkaAvslut(svar: unknown): { kurs: number; datum: string } {
  const s = svar as { last?: unknown; timeOfLast?: unknown };
  if (typeof s?.last !== 'number' || !(s.last > 0) || typeof s.timeOfLast !== 'number') {
    throw new Error('Okänt format på kursen från Avanza.');
  }
  return { kurs: s.last, datum: today(new Date(s.timeOfLast)) };
}

export function tolkaNav(svar: unknown): { kurs: number; datum: string } {
  const s = svar as { nav?: unknown; navDate?: unknown };
  const datum = typeof s?.navDate === 'string' ? s.navDate.slice(0, 10) : '';
  if (typeof s?.nav !== 'number' || !(s.nav > 0) || !/^\d{4}-\d\d-\d\d$/.test(datum)) {
    throw new Error('Okänt format på fondkursen från Avanza.');
  }
  return { kurs: s.nav, datum };
}

/** ECB:s dagskurser, äldst först och omräknade från euro till kronor. */
export function tolkaEcb(xml: string): Valutor[] {
  const dagar = xml.split(/<Cube time=/).slice(1).flatMap((del): Valutor[] => {
    const datum = del.slice(1, 11);
    const perEuro = (v: string) =>
      v === 'EUR' ? 1 : Number(del.match(new RegExp(`currency=["']${v}["'] rate=["']([\\d.]+)`))?.[1]);
    const kurser = Object.fromEntries(VALUTOR.map((v) => [v, perEuro('SEK') / perEuro(v)])) as Record<Currency, number>;
    const hel = /^\d{4}-\d\d-\d\d$/.test(datum) && Object.values(kurser).every((k) => k > 0 && Number.isFinite(k));
    return hel ? [{ kurser, datum, kalla: 'ECB' }] : [];
  });
  if (dagar.length === 0) throw new Error('Okänt format från ECB.');
  return dagar.sort((a, b) => a.datum.localeCompare(b.datum));
}

export function tolkaRiksbank(svar: unknown): Valutor {
  if (!Array.isArray(svar)) throw new Error('Okänt format från Riksbanken.');
  const kurser = { SEK: 1 } as Record<Currency, number>;
  let datum = '9999';
  for (const v of VALUTOR.slice(1)) {
    const o = svar.find((x) => x?.seriesId === `SEK${v}PMI`);
    if (!(o?.value > 0) || typeof o.date !== 'string') throw new Error(`Riksbanken saknar ${v}.`);
    kurser[v] = o.value;
    if (o.date < datum) datum = o.date;
  }
  return { kurser, datum };
}
