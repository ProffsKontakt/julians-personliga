import { isWon, tb, vardeMedKostnad } from './analytics.ts';
import { flyttaManad } from './fastakostnader.ts';
import { kostnadOkand } from './foretag.ts';
import type { Deal, FixedCost, Mal } from './types';

/** Så många hela månader takten och de fasta kostnaderna räknas på. */
export const TAKTMANADER = 3;

export interface Mallage {
  vunnet: number;
  antal: number;
  fakturerat: number;
  /** Aldrig under noll. */
  kvar: number;
  /** Andel av perioden som gått, 0 till 1. */
  tid: number;
  /** Hela och delar av månader som är kvar. */
  manaderKvar: number;
  /** Snitt per månad över de senaste hela månaderna. Saknas före den första. */
  takt?: { varde: number; antal: number; manader: number };
  /** Vad som krävs per månad. Saknas när perioden är slut. `antal` kräver en snittaffär. */
  behov?: { varde: number; antal?: number };
  /** Ordervärdet vid periodens slut om takten håller i sig. */
  prognos?: number;

  /** Täckningsgraden hittills, i procent, på affärer med känd kostnad. */
  tg?: number;
  /** Affärer utan känd kostnad. De räknas i `vunnet` men inte i resultatet. */
  utanKostnad: number;
  /** Resultat hittills och dess andel av ordervärdet. Saknas utan fasta kostnader. */
  resultat?: number;
  marginal?: number;
  /** Fasta kostnader per månad framåt: medianen av de senaste hela månaderna. */
  fastaPerManad?: number;
  /** Täckningsgraden som resten av affärerna måste ha för att marginalmålet ska nås. */
  tgResten?: number;
  /** Månader vars fasta kostnader är under hälften av månaden före. */
  tveksamma: string[];
  /** Vunnet per månad, från periodens start till och med nu. */
  manader: { manad: string; varde: number }[];
}

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

function manaderna(fran: string, till: string): string[] {
  const ut: string[] = [];
  for (let m = fran; m <= till; m = flyttaManad(m, 1)) ut.push(m);
  return ut;
}

/**
 * Var bolaget står mot ett mål.
 *
 * `fasta` är de utvecklade kostnaderna, en rad per månad. Innevarande månad är
 * inte slut, så den räknas aldrig in i takten.
 */
export function mallage(mal: Mal, deals: Deal[], fasta: FixedCost[], idag: string): Mallage {
  const nu = idag.slice(0, 7);
  const [ar, m, dag] = idag.split('-').map(Number);
  const dagar = new Date(Date.UTC(ar, m, 0)).getUTCDate();

  const vunna = deals.filter((d) => isWon(d) && d.stangd);
  const i = (d: Deal) => d.stangd!.slice(0, 7);
  const period = vunna.filter((d) => i(d) >= mal.start && i(d) <= mal.slut);
  const summa = (ds: Deal[]) => ds.reduce((a, d) => a + d.varde, 0);
  const kostnad = (manad: string) =>
    fasta.filter((c) => c.manad === manad).reduce((a, c) => a + c.belopp, 0);

  const vunnet = summa(period);
  const kvar = Math.max(mal.ordervarde - vunnet, 0);

  const alla = manaderna(mal.start, mal.slut);
  const kommande = alla.filter((x) => x > nu).length;
  const manaderKvar = kommande + (alla.includes(nu) ? (dagar - dag) / dagar : 0);

  // Takten får räknas på månader före periodens start: ett nytt år börjar inte om från noll.
  const forsta = vunna.map(i).sort()[0];
  const hela: string[] = [];
  for (let x = flyttaManad(nu, -1); hela.length < TAKTMANADER && forsta && x >= forsta; x = flyttaManad(x, -1)) {
    hela.push(x);
  }
  const underlag = vunna.filter((d) => hela.includes(i(d)));
  const takt = hela.length > 0
    ? { varde: summa(underlag) / hela.length, antal: underlag.length / hela.length, manader: hela.length }
    : undefined;
  const pagar = manaderKvar > 0;
  const perManad = kvar / manaderKvar;
  const snitt = takt && takt.antal > 0 ? takt.varde / takt.antal : undefined;

  const bidrag = period.reduce((a, d) => a + tb(d), 0);
  const medKostnad = vardeMedKostnad(period);
  const gangna = alla.filter((x) => x <= nu);
  const fastaHittills = gangna.reduce((a, x) => a + kostnad(x), 0);
  const kanda = hela.map(kostnad).filter((k) => k > 0);
  const fastaPerManad = kanda.length > 0 ? median(kanda) : undefined;

  let tgResten: number | undefined;
  if (mal.marginal !== undefined && fastaPerManad !== undefined && kvar > 0 && pagar) {
    // Månaden som pågår har inte fått alla sina kostnader än.
    const denna = alla.includes(nu) ? Math.max(fastaPerManad - kostnad(nu), 0) : 0;
    const fastaTotalt = fastaHittills + denna + kommande * fastaPerManad;
    tgResten = (((mal.marginal / 100) * mal.ordervarde + fastaTotalt - bidrag) / kvar) * 100;
  }

  const harResultat = fastaHittills > 0 && period.length > 0;
  return {
    vunnet,
    antal: period.length,
    fakturerat: summa(period.filter((d) => d.status === 'fakturerad')),
    kvar,
    tid: 1 - manaderKvar / alla.length,
    manaderKvar,
    takt,
    behov: pagar ? { varde: perManad, antal: snitt ? perManad / snitt : undefined } : undefined,
    prognos: takt && pagar ? vunnet + takt.varde * manaderKvar : undefined,
    tg: medKostnad > 0 ? (bidrag / medKostnad) * 100 : undefined,
    utanKostnad: period.filter(kostnadOkand).length,
    resultat: harResultat ? bidrag - fastaHittills : undefined,
    marginal: harResultat && vunnet > 0 ? ((bidrag - fastaHittills) / vunnet) * 100 : undefined,
    fastaPerManad,
    tgResten,
    tveksamma: gangna.filter((x) => x < nu && kostnad(x) < kostnad(flyttaManad(x, -1)) / 2),
    manader: gangna.map((x) => ({ manad: x, varde: summa(period.filter((d) => i(d) === x)) })),
  };
}

/** Målet som visas först: det som pågår, annars nästa, annars det senaste. */
export function aktuelltMal(mal: Mal[], manad: string): Mal | undefined {
  const iOrdning = [...mal].sort((a, b) => a.start.localeCompare(b.start));
  return iOrdning.find((x) => x.slut >= manad) ?? iOrdning[iOrdning.length - 1];
}
