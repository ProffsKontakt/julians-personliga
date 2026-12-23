import { isWon, summarizeBusiness, type BusinessSummary } from './analytics.ts';
import { flyttaManad } from './fastakostnader.ts';
import type { Deal, Produkt } from './types';

/**
 * Vad som säljs, tillsammans med vad, och av vem.
 *
 * Allt räknas på avgjorda affärer. En vunnen affär utan känt innehåll räknas
 * aldrig som "utan solpaneler": den står utanför, och antalet redovisas.
 */

export const PRODUKT_META: Record<Produkt, string> = {
  batteri: 'Batteri',
  sol: 'Solpaneler',
  laddbox: 'Laddbox',
  varmepump: 'Värmepump',
  ovrigt: 'Övrigt',
};
/** De fyra som går att sälja ihop. "Övrigt" betyder att ingen av dem är med. */
export const HUVUDPRODUKTER = ['batteri', 'sol', 'laddbox', 'varmepump'] as const;

/** Under det här antalet säger en andel mer om slumpen än om säljaren. */
export const MINST_AVGJORDA = 10;

/** 'alla', '3m' (den här månaden och de två före) eller 'YYYY-MM'. */
export type Period = string;

/** Affärer som avgjorts i perioden, vunna och förlorade. */
export function avgjordaI(deals: Deal[], period: Period, nu: string): Deal[] {
  const fran = period === '3m' ? flyttaManad(nu, -2) : period === 'alla' ? '' : period;
  const till = period === '3m' ? nu : period === 'alla' ? '9999-12' : period;
  return deals.filter((d) => {
    const m = d.stangd?.slice(0, 7);
    return m !== undefined && m >= fran && m <= till;
  });
}

/** Vunna affärer per månad, från den första till och med `nu`. En månad utan affärer är en äkta nolla. */
export function vunnaPerManad(deals: Deal[], nu: string): { manad: string; antal: number }[] {
  const per = new Map<string, number>();
  for (const d of deals) {
    if (!isWon(d) || !d.stangd) continue;
    const m = d.stangd.slice(0, 7);
    per.set(m, (per.get(m) ?? 0) + 1);
  }
  if (per.size === 0) return [];
  const kanda = [...per.keys()].sort();
  const sista = kanda[kanda.length - 1] > nu ? kanda[kanda.length - 1] : nu;
  const ut = [];
  for (let m = kanda[0]; m <= sista; m = flyttaManad(m, 1)) ut.push({ manad: m, antal: per.get(m) ?? 0 });
  return ut;
}

export interface Produktmix {
  /** Affärerna andelarna räknas på. */
  bas: number;
  /** Vunna affärer med känt innehåll, oavsett produkt. */
  kanda: number;
  /** Vunna affärer vars innehåll är okänt. De ingår inte. */
  okanda: number;
  med: { produkt: Produkt; antal: number }[];
  /** Bara den valda produkten, inget mer. */
  ensam: number;
}

/** Hur ofta de andra produkterna såldes i samma affär som `produkt`. */
export function saldesMed(deals: Deal[], produkt: Produkt): Produktmix {
  const vunna = deals.filter(isWon);
  const kanda = vunna.filter((d) => d.innehall);
  const bas = kanda.filter((d) => d.innehall!.produkter.includes(produkt));
  return {
    bas: bas.length,
    kanda: kanda.length,
    okanda: vunna.length - kanda.length,
    med: HUVUDPRODUKTER.filter((p) => p !== produkt)
      .map((p) => ({ produkt: p, antal: bas.filter((d) => d.innehall!.produkter.includes(p)).length }))
      .sort((a, b) => b.antal - a.antal),
    ensam: bas.filter((d) => d.innehall!.produkter.length === 1).length,
  };
}

export interface Grupp extends BusinessSummary {
  namn: string;
  /** Andel av affärerna med känt innehåll som har minst två produkter, i procent. */
  fleraProdukter?: number;
}

function sammanfatta(namn: string, deals: Deal[]): Grupp {
  const kanda = deals.filter((d) => isWon(d) && d.innehall);
  const flera = kanda.filter((d) => d.innehall!.produkter.length > 1).length;
  return {
    namn,
    ...summarizeBusiness(deals, []),
    fleraProdukter: kanda.length > 0 ? (flera / kanda.length) * 100 : undefined,
  };
}

/** En sammanfattning per grupp. Affärer utan värde i fältet står utanför. */
export function perGrupp(deals: Deal[], nyckel: (d: Deal) => string | undefined): Grupp[] {
  const map = new Map<string, Deal[]>();
  for (const d of deals) {
    const k = nyckel(d);
    if (!k) continue;
    const lista = map.get(k);
    if (lista) lista.push(d);
    else map.set(k, [d]);
  }
  return [...map]
    .map(([namn, lista]) => sammanfatta(namn, lista))
    .sort((a, b) => b.tb - a.tb || b.antalVunna - a.antalVunna || a.namn.localeCompare(b.namn, 'sv'));
}

/** Batterimärkena efter antal sålda affärer. */
export function batterimarken(deals: Deal[]): Grupp[] {
  return perGrupp(deals.filter(isWon), (d) => d.innehall?.batteri?.marke).sort(
    (a, b) => b.antalVunna - a.antalVunna || b.tb - a.tb,
  );
}

export interface Jamforelse {
  saljare: Grupp;
  ovriga: Grupp;
  /** Vinstfrekvens per leadkälla. Olika källor är olika svåra. */
  kallor: { namn: string; saljare: Grupp; ovriga?: Grupp }[];
}

/** En säljare mot alla andra, i samma period. */
export function jamfor(deals: Deal[], namn: string): Jamforelse {
  const egna = deals.filter((d) => d.saljare === namn);
  const andras = deals.filter((d) => d.saljare && d.saljare !== namn);
  const kallor = new Map(perGrupp(andras, (d) => d.kalla).map((g) => [g.namn, g]));
  const avgjorda = (g: Grupp) => g.antalVunna + g.antalForlorade;
  return {
    saljare: sammanfatta(namn, egna),
    ovriga: sammanfatta('Övriga', andras),
    kallor: perGrupp(egna, (d) => d.kalla)
      .map((g) => ({ namn: g.namn, saljare: g, ovriga: kallor.get(g.namn) }))
      .sort((a, b) => avgjorda(b.saljare) - avgjorda(a.saljare)),
  };
}
