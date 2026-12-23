import type { Kalla } from './types';

/** De delar av modellens svar som behövs här. Allt annat hoppas över. */
interface Del {
  type: string;
  text?: string;
  content?: unknown;
}

/**
 * Texten och källorna ur en eller flera turer.
 *
 * Text med källhänvisning kommer uppdelad mitt i meningen, så delarna läggs
 * ihop utan skiljetecken. En paus kan dela svaret på två turer, så alla turer
 * räknas. Modellens "jag söker efter…" före första rubriken är inte lägesbilden.
 */
export function sammanstall(delar: Del[]): { text: string; kallor: Kalla[] } {
  const allt = delar.map((d) => (d.type === 'text' ? (d.text ?? '') : '')).join('');
  const start = allt.lastIndexOf('## Läget');
  const kallor = new Map<string, Kalla>();
  for (const d of delar) {
    // Ett sökfel är ett objekt i stället för en lista.
    if (d.type !== 'web_search_tool_result' || !Array.isArray(d.content)) continue;
    for (const r of d.content) {
      if (r?.type === 'web_search_result' && /^https?:\/\//.test(r.url)) {
        kallor.set(r.url, { titel: String(r.title || r.url), url: r.url });
      }
    }
  }
  return { text: allt.slice(Math.max(start, 0)).trim(), kallor: [...kallor.values()].slice(0, 20) };
}
