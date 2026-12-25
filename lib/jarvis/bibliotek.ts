import { today } from '../utils.ts';
import { fyllI, type Belopp } from './belopp.ts';

/** Ett samtal i biblioteket: en tråd med Jarvis, eller alla frågor om ett papper. */
export interface Samtalsrad {
  sort: 'jarvis' | 'papper';
  /** Trådens id, eller källans nummer på pappret. */
  id: string;
  typ: string | null;
  rubrik: string;
  antal: number;
  senast: string;
  /** Raden som passar sökningen bäst, annars den senaste. */
  fraga: string;
  svar: string;
  belopp: Belopp;
}

/**
 * Ett äldre svar som läses igen av modellen. Namnen byts ut: {{innehav.3.varde}}
 * kan vara ett annat innehav i dag, och då hade fel belopp satts in.
 */
export const utanBelopp = (svar: string): string =>
  svar.replace(/\{\{[^{}]*\}\}/g, '(beloppet då)').replace(/ ?\[\d{1,2}\]/g, '');

export interface Bit {
  text: string;
  traff: boolean;
}

const LANGD = 150;
const ord = (sok: string) => sok.toLowerCase().split(/\s+/).filter(Boolean);

/** Några ord ur svaret, runt träffen när man söker. Träffarna är märkta. */
export function utdrag(r: Pick<Samtalsrad, 'fraga' | 'svar' | 'belopp'>, sok: string): Bit[] {
  const sokta = ord(sok);
  const ren = (t: string) => t.replace(/\*\*/g, '').replace(/^\s*(?:-|#+)\s+/gm, '').replace(/ ?\[\d{1,2}\]/g, '').replace(/\s+/g, ' ').trim();
  const svar = ren(fyllI(r.svar, r.belopp));
  const plats = (t: string) => Math.min(...sokta.map((o) => t.toLowerCase().indexOf(o)).filter((i) => i >= 0));
  const text = Number.isFinite(plats(svar)) || !Number.isFinite(plats(ren(r.fraga))) ? svar : ren(r.fraga);

  const traff = plats(text);
  let fran = Number.isFinite(traff) && traff > LANGD * 0.6 ? traff - 40 : 0;
  // Börja vid ett helt ord.
  if (fran > 0) fran = text.indexOf(' ', fran) + 1 || fran;
  let till = Math.min(text.length, fran + LANGD);
  if (till < text.length) till = Math.max(text.lastIndexOf(' ', till), fran + LANGD / 2);
  return markera(`${fran > 0 ? '… ' : ''}${text.slice(fran, till)}${till < text.length ? ' …' : ''}`, sok);
}

export function markera(text: string, sok: string): Bit[] {
  const sokta = ord(sok).sort((a, b) => b.length - a.length);
  if (sokta.length === 0) return [{ text, traff: false }];
  const monster = new RegExp(`(${sokta.map((o) => o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'giu');
  // Vid en delning med en grupp är varannan bit träffen.
  return text.split(monster).flatMap((t, i) => (t ? [{ text: t, traff: i % 2 === 1 }] : []));
}

/** "I dag", "I går" och därefter månaden. Raderna kommer senaste först. */
export function perTid(rader: Samtalsrad[], idag: string): [string, Samtalsrad[]][] {
  const igar = today(new Date(Date.parse(`${idag}T12:00:00Z`) - 86_400_000));
  const grupper = new Map<string, Samtalsrad[]>();
  for (const r of rader) {
    const dag = today(new Date(r.senast));
    const manad = new Date(`${dag}T12:00:00Z`).toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm', month: 'long', year: 'numeric' });
    const namn = dag >= idag ? 'I dag' : dag === igar ? 'I går' : manad[0].toUpperCase() + manad.slice(1);
    grupper.set(namn, [...(grupper.get(namn) ?? []), r]);
  }
  return [...grupper];
}

/** Dit raden leder. En tråd med Jarvis öppnas i rutan i stället. */
export const pappersadress = (r: Samtalsrad): string => `/kapital/analys/${r.typ}/${r.id}?fraga`;
