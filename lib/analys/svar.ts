import type { Forslag } from '../jarvis/forslag';
import type { Kalla } from '../types';

/**
 * Svaret på en fråga om ett papper: från modellens ström till text med
 * numrerade källor, och från text till det som ritas. Ren kod utan nätverk.
 */

/** En rad i strömmen till telefonen, som JSON. */
export type Strangrad =
  | { t: 'puls' }
  /** Modellen söker. Det som skrevs före var inte svaret. */
  | { t: 'sok' }
  | { t: 'text'; v: string }
  /** Kronorna som svaret får hänvisa till. De går bara till telefonen, aldrig till modellen. */
  | { t: 'belopp'; v: Record<string, number> }
  | { t: 'klar'; svar: string; bedomning: Bedomning | null; kallor: Kalla[]; sparad: boolean; avkortad: boolean }
  /** Kommer efter `klar`, och bara om de gick att skriva. */
  | { t: 'forslag'; v: Forslag }
  | { t: 'fel'; message: string };

export type Bedomning = 'kop' | 'vanta' | 'avsta';

/** De delar av modellens händelser som behövs här. */
export interface Handelse {
  type: string;
  content_block?: { type: string };
  delta?: object;
}

const MINST = 80;

/**
 * Samlar svaret medan det kommer. "Jag söker efter…" före en sökning är inte
 * svaret, så texten börjar om när ett verktyg körs. En hänvisning blir [1].
 */
export class Svarssamlare {
  private nu = '';
  private fore: string[] = [];
  private nya: string[] = [];
  readonly kallor: Kalla[] = [];

  ta(h: Handelse): Strangrad[] {
    if (h.type === 'content_block_start') {
      const typ = h.content_block?.type ?? '';
      if (!/tool/.test(typ)) return [];
      if (this.nu.trim()) this.fore.push(this.nu);
      this.nu = '';
      return typ === 'server_tool_use' ? [{ t: 'sok' }] : [];
    }
    if (h.type === 'content_block_delta') {
      const d = (h.delta ?? {}) as { type?: string; text?: string; citation?: { url?: unknown; title?: unknown } };
      if (d.type === 'text_delta' && d.text) return this.skriv(d.text);
      const { url, title } = d.citation ?? {};
      if (typeof url === 'string' && /^https?:\/\//.test(url)) this.nya.push(this.nummer(url, title));
      return [];
    }
    if (h.type === 'content_block_stop' && this.nya.length) {
      const text = [...new Set(this.nya)].join('');
      this.nya = [];
      return this.skriv(text);
    }
    return [];
  }

  /** Skrev modellen klart och sökte sedan i onödan är det längsta stycket svaret. */
  get text(): string {
    const nu = this.nu.trim();
    if (nu.length >= MINST || this.fore.length === 0) return nu;
    const langst = this.fore.reduce((a, b) => (b.length > a.length ? b : a)).trim();
    return langst.length > nu.length ? [langst, nu].filter(Boolean).join('\n\n') : nu;
  }

  private skriv(v: string): Strangrad[] {
    this.nu += v;
    return [{ t: 'text', v }];
  }

  private nummer(url: string, titel: unknown): string {
    let i = this.kallor.findIndex((k) => k.url === url);
    if (i < 0) i = this.kallor.push({ titel: String(titel || url), url }) - 1;
    return ` [${i + 1}]`;
  }
}

const BEDOMNING: Record<string, Bedomning> = { köp: 'kop', vänta: 'vanta', avstå: 'avsta' };

/** Första raden "BEDÖMNING: Köp" blir en märkning. Resten är svaret. */
export function delaBedomning(svar: string): { bedomning: Bedomning | null; text: string } {
  const m = svar.match(/^\s*\**BEDÖMNING:\s*\**\s*(köp|vänta|avstå)(?!\p{L})[.*]*\s*/iu);
  return m ? { bedomning: BEDOMNING[m[1].toLowerCase()], text: svar.slice(m[0].length) } : { bedomning: null, text: svar };
}

export type Bit = { typ: 'text' | 'fet'; text: string } | { typ: 'kalla'; nummer: number };
export type Stycke = { typ: 'rubrik' | 'stycke'; bitar: Bit[] } | { typ: 'lista'; rader: Bit[][] };

function bitar(rad: string): Bit[] {
  return rad.split(/(\*\*[^*]+\*\*|\s?\[\d{1,2}\])/).flatMap((d): Bit[] => {
    if (!d) return [];
    const nr = d.match(/^\s?\[(\d+)\]$/);
    if (nr) return [{ typ: 'kalla', nummer: Number(nr[1]) }];
    return [d.startsWith('**') && d.endsWith('**') && d.length > 4 ? { typ: 'fet', text: d.slice(2, -2) } : { typ: 'text', text: d }];
  });
}

/** Rubriker, listor och stycken. Allt annat visas som det står, aldrig som HTML. */
export function dela(svar: string): Stycke[] {
  const ut: Stycke[] = [];
  let ny = true;
  for (const rad of svar.split('\n').map((r) => r.trim())) {
    const sist = ut.at(-1);
    if (!rad) {
      ny = true;
      continue;
    }
    const rubrik = rad.match(/^#{1,4}\s+(.*)/);
    const punkt = rad.match(/^(?:[-*•]|\d{1,2}[.)])\s+(.*)/);
    if (rubrik) ut.push({ typ: 'rubrik', bitar: bitar(rubrik[1].replace(/\*\*/g, '')) });
    else if (punkt) {
      if (sist?.typ === 'lista') sist.rader.push(bitar(punkt[1]));
      else ut.push({ typ: 'lista', rader: [bitar(punkt[1])] });
    } else if (sist?.typ === 'stycke' && !ny) sist.bitar.push({ typ: 'text', text: ' ' }, ...bitar(rad));
    else ut.push({ typ: 'stycke', bitar: bitar(rad) });
    ny = false;
  }
  return ut;
}
