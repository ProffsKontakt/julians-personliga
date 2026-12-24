import type { BusinessSummary } from './analytics';

export interface Punkt {
  text: string;
  href: string;
}

interface Underlag {
  harForetag: boolean;
  manaden: Pick<BusinessSummary, 'fastaKostnader'>;
  totalt: Pick<BusinessSummary, 'ejFakturerat' | 'pipelineUtanSannolikhetAntal'>;
  innehav: number;
  utanKurs: number;
  /** Månaden vars insättning ser ut att vara glömd, i text. */
  glomd: string | null;
  /** Dagar sedan senaste passet. `null`: inget pass loggat. */
  dagarSedanPass: number | null;
  kr: (n: number) => string;
}

/**
 * Det Jarvis säger på Hem: högst tre saker som går att göra något åt.
 *
 * Varje mening vilar på en siffra som finns. Saknas underlaget sägs ingenting
 * om den delen, och är allt i ordning svarar den med en tom lista.
 */
export function lagesrapport(u: Underlag): Punkt[] {
  const ut: Punkt[] = [];
  if (u.harForetag && u.totalt.ejFakturerat > 0) {
    ut.push({ text: `${u.kr(u.totalt.ejFakturerat)} är vunnet men inte fakturerat`, href: '/foretag/affarer' });
  }
  if (u.harForetag && u.manaden.fastaKostnader === 0) {
    ut.push({ text: 'Fasta kostnader saknas, så nollpunkten är okänd', href: '/foretag/kostnader' });
  }
  if (u.glomd) {
    ut.push({ text: `Ingen insättning inlagd för ${u.glomd}`, href: '/kapital?vy=konton' });
  }
  if (u.utanKurs > 0) {
    ut.push({ text: `${u.utanKurs} av ${u.innehav} innehav saknar kurs`, href: '/kapital' });
  }
  if (u.dagarSedanPass !== null && u.dagarSedanPass >= 4) {
    ut.push({ text: `${u.dagarSedanPass} dagar sedan senaste passet`, href: '/kraft' });
  }
  const n = u.totalt.pipelineUtanSannolikhetAntal;
  if (u.harForetag && n > 0) {
    ut.push({ text: `${n} ${n === 1 ? 'öppen affär' : 'öppna affärer'} saknar sannolikhet`, href: '/foretag' });
  }
  return ut.slice(0, 3);
}
