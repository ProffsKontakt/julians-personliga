import type { PortfolioSummary } from './analytics';
import type { Cash } from './konton';
import type { CashFlow, ISODate, Kapitaldag } from './types';

/** Det som gått in i portföljen utifrån, plus eller minus. Överföringar flyttar bara. */
const utifran = (c: CashFlow) => (c.type === 'insattning' ? c.amount : c.type === 'uttag' ? -c.amount : 0);

/** Insatt minus uttaget till och med dagen. */
export function insattTill(floden: CashFlow[], dag: ISODate): number {
  return floden.reduce((a, c) => (c.date <= dag ? a + utifran(c) : a), 0);
}

export interface Avkastning {
  /** Insatt minus uttaget. */
  insatt: number;
  /** Innehav och cash i dag. */
  varde: number;
  vinst: number;
  /** I procent av det insatta. Saknas när mer är uttaget än insatt. */
  procent?: number;
  /**
   * Hur mycket av det som ägs som raderna inte förklarar. Över noll saknas en
   * insättning, under noll syns en del av det insatta varken som innehav eller cash.
   */
  glapp: number;
  /** Förklarar raderna det som ägs? Först då betyder vinsten något. */
  stammer: boolean;
}

/**
 * Vinsten på de egna pengarna. Den går bara att räkna när varje insättning finns
 * med, och det går att pröva: det innehaven kostade plus cashen ska vara det som
 * satts in, plus det som tjänats på vägen.
 */
export function avkastning(s: PortfolioSummary, cash: Cash, floden: CashFlow[], idag: ISODate): Avkastning {
  const insatt = insattTill(floden, idag);
  const varde = s.marketValue + cash.summa;
  const kostat = s.costBasis + cash.summa;
  const vinst = varde - insatt;
  const glapp = kostat - (insatt + s.realized + s.dividends + s.interest - s.fees - s.tax);
  return {
    insatt,
    varde,
    vinst,
    procent: insatt > 0 ? (vinst / insatt) * 100 : undefined,
    glapp,
    // Ören, avrundade andelar och växelkurser ska inte larma.
    stammer: insatt > 0 && cash.okanda === 0 && Math.abs(glapp) <= Math.max(100, kostat * 0.02),
  };
}

const manadEfter = (manad: string, steg: number) => {
  const [ar, m] = manad.split('-').map(Number);
  return new Date(Date.UTC(ar, m - 1 + steg, 1)).toISOString().slice(0, 7);
};

/** Insatt minus uttaget per månad, från den första raden, högst ett år bakåt. */
export function insattPerManad(floden: CashFlow[], idag: ISODate): { manad: string; belopp: number }[] {
  const rader = floden.filter((c) => utifran(c) !== 0 && c.date <= idag);
  if (rader.length === 0) return [];
  const nu = idag.slice(0, 7);
  const forsta = rader.reduce((a, c) => (c.date < a ? c.date : a), idag).slice(0, 7);
  const ut: { manad: string; belopp: number }[] = [];
  for (let i = -11; i <= 0; i++) {
    const manad = manadEfter(nu, i);
    if (manad < forsta) continue;
    ut.push({ manad, belopp: rader.reduce((a, c) => (c.date.startsWith(manad) ? a + utifran(c) : a), 0) });
  }
  return ut;
}

/**
 * Månaden vars insättning ser ut att vara glömd. Krävs två månader i rad med
 * insättningar före, och att den dag de brukar komma är passerad.
 */
export function glomdInsattning(floden: CashFlow[], idag: ISODate): string | null {
  const ins = floden.filter((c) => c.type === 'insattning');
  const har = (manad: string) => ins.some((c) => c.date.startsWith(manad));
  const nu = idag.slice(0, 7);
  const senaste = [-1, -2, -3].map((i) => manadEfter(nu, i));
  const dagar = ins.filter((c) => senaste.includes(c.date.slice(0, 7))).map((c) => Number(c.date.slice(8)));
  const manad = Number(idag.slice(8)) > Math.max(0, ...dagar) ? nu : senaste[0];
  return !har(manad) && har(manadEfter(manad, -1)) && har(manadEfter(manad, -2)) ? manad : null;
}

/** Portföljens värde de dagar appen varit öppen, med det som då var insatt. */
export function vardekurva(historik: Kapitaldag[], floden: CashFlow[]) {
  return historik.map((d) => ({ dag: d.dag, varde: d.innehav + d.cash, insatt: insattTill(floden, d.dag) }));
}
