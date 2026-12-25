import { fallet } from '../teknik/provning.ts';
import type { Ljus } from '../teknik/verktyg.ts';

/*
 * Det simulerade kontots bokföring. Ren räkning utan nät, så att den går att pröva.
 *
 * Modellen bestämmer vad som ska köpas och säljas. Allt annat avgörs här: vilken kurs det blir,
 * vad det kostar, när stoppet löser ut och hur mycket som får satsas. En affär får aldrig en kurs
 * som var känd när beslutet togs.
 */

export type Posttyp = 'aktie' | 'etf' | 'krypto';
export type Valuta = 'USD' | 'EUR' | 'SEK';
export type Poststatus = 'vantar' | 'oppen' | 'saljs' | 'stangd' | 'struken';

export interface Motiv {
  tes: string;
  skal: string[];
  fel: string;
  dagar: number;
  overtygelse: 'hog' | 'medel' | 'lag';
  kallor: { titel: string; url: string }[];
}

export interface Post {
  id: string;
  /** Omgången som beslutade köpet. */
  omgang: string;
  papper: string;
  typ: Posttyp;
  namn: string;
  valuta: Valuta;
  beslutad: string;
  belopp: number;
  stopp: number;
  motiv: Motiv;
  status: Poststatus;
  kopDag: string | null;
  kopKurs: number | null;
  /** Dollar per enhet av papprets valuta. */
  kopVaxel: number | null;
  /** Alla kostnader för köpet, i dollar. */
  kopAvgift: number | null;
  antal: number | null;
  saljBeslutad: string | null;
  saljMotiv: string | null;
  saljDag: string | null;
  saljKurs: number | null;
  saljVaxel: number | null;
  saljAvgift: number | null;
  saljOrsak: 'beslut' | 'stopp' | null;
}

/** Dagsstaplar per papper, äldst först. */
export type Kurser = ReadonlyMap<string, Ljus[]>;
/** Dollar per enhet av valutan, som den var känd före dagens öppning. */
export type Vaxel = (valuta: Valuta, dag: string) => number;

/** Avgifterna är antaganden om vad en vanlig privatkund betalar. Allt i procent av affären. */
export const AVGIFT = {
  courtage: 0.25,
  /** Lägsta courtage, i papprets valuta. */
  minst: 1,
  vaxling: 0.25,
  krypto: 0.6,
  /** Skillnaden mellan köp- och säljkurs. */
  spread: 0.1,
} as const;

/** Taken per innehav, i andelar av kontot. Modellen får välja mindre, aldrig mer. */
export const TAK: Record<Posttyp, number> = { aktie: 0.2, etf: 0.6, krypto: 0.15 };
export const KRYPTOTAK = 0.25;
export const STOPP: Record<Posttyp, [number, number]> = { aktie: [8, 30], etf: [8, 35], krypto: [15, 45] };
export const HOGST_INNEHAV = 8;
export const HOGST_NYA = 3;
/** Under det här äter lägsta courtaget för mycket av affären. */
export const MINSTA_AFFAR = 150;
/** Dagar innan ett sålt papper får köpas igen. */
export const VILA = 14;

const DYGN = 86_400_000;
const dagtext = new Map<number, string>();
/** Skuggkontona frågar om samma dagar miljontals gånger, därför minns den svaret. */
export function dagUr(t: number): string {
  let d = dagtext.get(t);
  if (d === undefined) {
    if (dagtext.size > 50_000) dagtext.clear();
    dagtext.set(t, (d = new Date(t).toISOString().slice(0, 10)));
  }
  return d;
}
export const dagarMellan = (fran: string, till: string) => Math.round((Date.parse(till) - Date.parse(fran)) / DYGN);

/** Vad en affär kostar i dollar. */
export function kostnad(typ: Posttyp, valuta: Valuta, belopp: number, vaxel: number): number {
  if (typ === 'krypto') return (belopp * (AVGIFT.krypto + AVGIFT.spread)) / 100;
  const courtage = Math.max((belopp * AVGIFT.courtage) / 100, AVGIFT.minst * vaxel);
  return courtage + (belopp * (AVGIFT.spread + (valuta === 'USD' ? 0 : AVGIFT.vaxling))) / 100;
}

/**
 * Så många som får plats, med avgiften inräknad. Aktier och fonder köps i hela andelar, som hos
 * de flesta svenska mäklare.
 */
export function antalFor(typ: Posttyp, valuta: Valuta, pengar: number, kurs: number, vaxel: number): number {
  const pris = kurs * vaxel;
  if (typ === 'krypto') return Math.max(0, pengar / (1 + (AVGIFT.krypto + AVGIFT.spread) / 100) / pris);
  let n = Math.floor(pengar / pris);
  while (n > 0 && n * pris + kostnad(typ, valuta, n * pris, vaxel) > pengar) n--;
  return n;
}

const kopt = (p: Post) => p.antal! * p.kopKurs! * p.kopVaxel! + p.kopAvgift!;
const salt = (p: Post) => p.antal! * p.saljKurs! * p.saljVaxel! - p.saljAvgift!;
const ags = (p: Post, dag: string) => p.kopDag !== null && p.kopDag <= dag && (p.saljDag === null || p.saljDag > dag);

/** Pengarna på kontot efter dagens affärer. */
export const kontanter = (start: number, poster: Post[], dag: string): number =>
  poster.reduce(
    (a, p) => a - (p.kopDag !== null && p.kopDag <= dag ? kopt(p) : 0) + (p.saljDag !== null && p.saljDag <= dag ? salt(p) : 0),
    start,
  );

/** Vinst eller förlust i procent för ett sålt innehav, med alla avgifter. */
export const resultat = (p: Post): number => (salt(p) / kopt(p) - 1) * 100;

/**
 * Källan räknar om gamla kurser vid en uppdelning av aktien. Kvoten mellan köpdagens kurs då och
 * nu säger hur mycket. Små skillnader är avrundning.
 */
function split(p: Post, l: Ljus[]): number {
  const da = l.find((x) => dagUr(x.t) === p.kopDag);
  const f = da ? da.o / p.kopKurs! : 1;
  return Math.abs(f - 1) > 0.02 ? f : 1;
}

/** Nivån där innehavet säljs: så här långt under den högsta stängningen sedan köpet. */
export function stoppniva(p: Post, l: Ljus[], fore: string): number {
  const f = split(p, l);
  let topp = p.kopKurs! * f;
  for (const x of l) {
    const d = dagUr(x.t);
    if (d >= fore) break;
    if (d >= p.kopDag!) topp = Math.max(topp, x.c);
  }
  return topp * (1 - p.stopp / 100);
}

/**
 * Räknar igenom dagarna sedan sist och ger tillbaka de innehav som ändrats. Köp och beslutade
 * försäljningar sker till öppningen första handelsdagen efter beslutet. Stoppet prövas mot dagens
 * lägsta kurs, bara på dagar som är slut, och öppnar kursen under stoppet blir det den sämre kursen.
 * `sedan` är för den som vet att allt före den dagen redan är räknat med samma kurser.
 */
export function avrakna(start: number, poster: Post[], kurser: Kurser, vaxel: Vaxel, idag: string, sedan = ''): Post[] {
  const alla = poster.map((p) => ({ ...p }));
  const ror = alla.filter((p) => p.status === 'vantar' || p.status === 'oppen' || p.status === 'saljs');
  if (ror.length === 0) return [];
  const andrade = new Set<Post>();
  const forst = ror.reduce((a, p) => (p.beslutad < a ? p.beslutad : a), idag);
  const fran = sedan > forst ? sedan : forst;
  const stapel = new Map(ror.map((p) => [p, new Map(kurser.get(p.papper)!.map((x) => [dagUr(x.t), x]))]));

  for (let t = Date.parse(fran); t <= Date.parse(idag); t += DYGN) {
    const dag = dagUr(t);
    const salj = (p: Post, kurs: number, orsak: 'beslut' | 'stopp') => {
      const f = split(p, kurser.get(p.papper)!);
      const v = vaxel(p.valuta, dag);
      // Kursen skrivs i samma mått som köpet, även om aktien delats upp sedan dess.
      p.saljKurs = kurs / f;
      p.saljVaxel = v;
      p.saljDag = dag;
      p.saljOrsak = orsak;
      p.saljAvgift = kostnad(p.typ, p.valuta, p.antal! * p.saljKurs * v, v);
      p.status = 'stangd';
      andrade.add(p);
    };
    for (const p of ror) {
      const x = stapel.get(p)!.get(dag);
      if (!x || p.kopDag === null || dag < p.kopDag) continue;
      if (p.status === 'saljs' && dag > p.saljBeslutad!) salj(p, x.o, 'beslut');
      else if ((p.status === 'oppen' || p.status === 'saljs') && dag < idag) provaStopp(p, x, dag, salj);
    }
    for (const p of ror) {
      const x = stapel.get(p)!.get(dag);
      if (!x || p.status !== 'vantar' || dag <= p.beslutad) continue;
      const v = vaxel(p.valuta, dag);
      // Aldrig mer än vad som finns kvar i dag heller, om källan var sen med den här dagen.
      const pengar = Math.min(p.belopp, kontanter(start, alla, dag), kontanter(start, alla, idag));
      const n = antalFor(p.typ, p.valuta, pengar, x.o, v);
      andrade.add(p);
      if (n * x.o * v < MINSTA_AFFAR / 2) {
        p.status = 'struken';
        continue;
      }
      Object.assign(p, { status: 'oppen', kopDag: dag, kopKurs: x.o, kopVaxel: v, antal: n, kopAvgift: kostnad(p.typ, p.valuta, n * x.o * v, v) });
      if (dag < idag) provaStopp(p, x, dag, salj);
    }
  }
  return [...andrade];

  function provaStopp(p: Post, x: Ljus, dag: string, salj: (p: Post, kurs: number, orsak: 'stopp') => void) {
    const niva = stoppniva(p, kurser.get(p.papper)!, dag);
    if (x.l <= niva) salj(p, Math.min(x.o, niva), 'stopp');
  }
}

/** Värdet i dollar av ett innehav efter en dag. */
function varde(p: Post, l: Ljus[], vaxel: Vaxel, dag: string): number {
  let kurs = p.kopKurs!;
  const f = split(p, l);
  for (const x of l) {
    const d = dagUr(x.t);
    if (d > dag) break;
    if (d >= p.kopDag!) kurs = x.c / f;
  }
  return p.antal! * kurs * vaxel(p.valuta, dag);
}

export interface Innehav {
  post: Post;
  varde: number;
  andel: number;
  /** Procent sedan köpet, med köpets avgift. */
  utveckling: number;
  stoppniva: number;
  /** Procent från senaste kursen ned till stoppet. */
  tillStopp: number;
}

export interface Lage {
  varde: number;
  kontanter: number;
  /** Vad samma pengar blivit i en global indexfond, köpt samma dag. */
  index: number;
  innehav: Innehav[];
  kurva: { dag: string; varde: number; index: number }[];
  storstaFall: number;
  indexFall: number;
  avgifter: number;
}

/**
 * Kontot dag för dag mot index. Indexkontot köper för allt första handelsdagen efter starten och
 * betalar samma avgifter.
 */
export function laget(konto: { start: number; dag: string }, poster: Post[], kurser: Kurser, index: Ljus[], vaxel: Vaxel, idag: string): Lage {
  const kopta = poster.filter((p) => p.kopDag !== null);
  const pa = (dag: string) =>
    kontanter(konto.start, kopta, dag) +
    kopta.reduce((a, p) => a + (ags(p, dag) ? varde(p, kurser.get(p.papper)!, vaxel, dag) : 0), 0);

  const dagar = index.filter((x) => dagUr(x.t) > konto.dag && dagUr(x.t) <= idag);
  let andelar = 0;
  const kurva = [{ dag: konto.dag, varde: konto.start, index: konto.start }];
  for (const x of dagar) {
    const dag = dagUr(x.t);
    const v = vaxel('EUR', dag);
    if (!andelar) andelar = (konto.start - kostnad('etf', 'EUR', konto.start, v)) / (x.o * v);
    kurva.push({ dag, varde: pa(dag), index: andelar * x.c * v });
  }
  const nu = pa(idag);
  // Kryptovalutor och amerikanska aktier handlas dagar då Xetra är stängt.
  const sist = kurva.at(-1)!;
  if (idag > sist.dag && nu !== sist.varde) kurva.push({ dag: idag, varde: nu, index: sist.index });

  return {
    varde: nu,
    kontanter: kontanter(konto.start, kopta, idag),
    index: sist.index,
    innehav: kopta
      .filter((p) => ags(p, idag))
      .map((p) => {
        const v = varde(p, kurser.get(p.papper)!, vaxel, idag);
        const niva = stoppniva(p, kurser.get(p.papper)!, idag);
        return {
          post: p,
          varde: v,
          andel: v / nu,
          utveckling: (v / kopt(p) - 1) * 100,
          stoppniva: niva,
          tillStopp: (1 - niva / kurser.get(p.papper)!.at(-1)!.c) * 100,
        };
      })
      .sort((a, b) => b.varde - a.varde),
    kurva,
    storstaFall: fallet(kurva.map((k) => k.varde)),
    indexFall: fallet(kurva.map((k) => k.index)),
    avgifter: kopta.reduce((a, p) => a + p.kopAvgift! + (p.saljAvgift ?? 0), 0),
  };
}
