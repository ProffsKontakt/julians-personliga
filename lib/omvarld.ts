import type { Kalla } from './types';

/** De delar av modellens svar som behövs här. Allt annat hoppas över. */
export interface Fynd {
  type: string;
  text?: string;
  citations?: { type?: string; url?: string; title?: string | null; cited_text?: string }[] | null;
  content?: unknown;
}

/** Så många källor får plats att läsa, om den som frågar inte sagt något annat. */
const HOGST = 40;

/** Text och tanke är svaret. Allt annat är verktyg som körs på vägen. */
const arSvar = (d: Fynd) => /^(text|thinking|redacted_thinking)$/.test(d.type);

/**
 * Texten från varje sökare, med källorna inskrivna som [1], [2], och samma
 * adress får samma nummer hos alla.
 *
 * Text med källhänvisning kommer uppdelad mitt i meningen, så delarna läggs
 * ihop utan skiljetecken. "Jag söker efter…" före den sista sökningen är inte fynd.
 */
export function numrera(sokare: Fynd[][], hogst = HOGST): { texter: string[]; kallor: Kalla[]; citat: string[]; belagda: boolean[] } {
  const nummer = new Map<string, number>();
  const kallor: Kalla[] = [];
  const citat: string[] = [];
  const belagda: boolean[] = [];
  const nr = (url: unknown, titel: unknown): number | null => {
    if (typeof url !== 'string' || !/^https?:\/\//.test(url)) return null;
    if (!nummer.has(url)) {
      if (kallor.length >= hogst) return null;
      kallor.push({ titel: String(titel || url), url });
      citat.push('');
      nummer.set(url, kallor.length);
    }
    return nummer.get(url)!;
  };
  const texter = sokare.map((delar, i) => {
    let hanvisat = false;
    const skriv = (bitar: Fynd[]) =>
      bitar
        .map((d) => {
          if (d.type !== 'text' || !d.text) return '';
          const egna = new Set<number>();
          for (const c of d.citations ?? []) {
            const n = nr(c.url, c.title);
            if (n === null) continue;
            egna.add(n);
            if (c.cited_text) citat[n - 1] += ` ${c.cited_text}`;
          }
          if (egna.size > 0) hanvisat = true;
          return d.text + [...egna].map((n) => ` [${n}]`).join('');
        })
        .join('')
        .trim();
    let text = skriv(delar.slice(delar.findLastIndex((d) => !arSvar(d)) + 1));
    // Avbruten mitt i en ny sökning: det som skrevs före den är allt som finns.
    if (!text) text = skriv(delar);
    belagda[i] = hanvisat;
    if (text.length < 200) return '';
    // Skrev sökaren utan hänvisningar får sammanställaren i alla fall veta vad som lästs.
    if (!hanvisat) {
      const lasta = delar
        .filter((d) => d.type === 'web_search_tool_result' && Array.isArray(d.content))
        .flatMap((d) => d.content as { url?: unknown; title?: unknown }[])
        .slice(0, 8)
        .flatMap((r) => {
          const n = nr(r?.url, r?.title);
          return n === null ? [] : [`[${n}] ${String(r.title ?? r.url)}`];
        });
      if (lasta.length) text += `\nLästa källor: ${[...new Set(lasta)].join('; ')}`;
    }
    return text;
  });
  return { texter, kallor, citat, belagda };
}

/** Bara nummer som finns i källistan. En påhittad hänvisning är värre än ingen. */
export const giltigaKallor = (nummer: number[], antal: number): number[] =>
  [...new Set(nummer)].filter((n) => Number.isInteger(n) && n >= 1 && n <= antal);
