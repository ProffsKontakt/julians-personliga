/*
 * Vad ett anrop kostat, i dollar. Priserna är Anthropics egna och gäller per miljon token.
 * Används bara för att visa kostnaden. En modell som saknas här räknas inte tyst som gratis.
 */

export interface Forbrukning {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  server_tool_use?: { web_search_requests: number } | null;
}

interface Pris {
  in: number;
  ut: number;
  /** Det som läses ur minnet. */
  minne: number;
  /** Över så här många token i frågan gäller det högre priset. */
  langt?: { over: number; in: number; ut: number; minne: number };
}

const PRISER: Record<string, Pris> = {
  'claude-opus-5': { in: 5, ut: 25, minne: 0.5 },
  'claude-opus-5-6': { in: 4, ut: 20, minne: 0.2 },
  'claude-haiku-5-5': { in: 0.1, ut: 0.5, minne: 0.01, langt: { over: 100_000, in: 0.5, ut: 2.5, minne: 0.05 } },
};
const SOKNING = 0.01;

export interface Steg {
  steg: string;
  modell: string;
  /** Token in och ut. Sökträffarna räknas in, en gång för varje gång modellen läser dem. */
  in: number;
  ut: number;
  sokningar: number;
  kostnad: number;
}

/**
 * Söker modellen flera gånger i samma anrop syns bara summan av det den läst. Gränsen för det högre
 * priset prövas mot summan, så att kostnaden hellre visas för hög än för låg.
 */
export function kostnadssteg(steg: string, modell: string, u: Forbrukning): Steg {
  const pris = PRISER[modell];
  if (!pris) throw new Error(`Priset för ${modell} saknas i lib/modellpris.ts.`);
  const skrivet = u.cache_creation_input_tokens ?? 0;
  const minne = u.cache_read_input_tokens ?? 0;
  const inne = u.input_tokens + skrivet + minne;
  const p = pris.langt && inne > pris.langt.over ? pris.langt : pris;
  const sokningar = u.server_tool_use?.web_search_requests ?? 0;
  const kostnad = ((u.input_tokens + 1.25 * skrivet) * p.in + minne * p.minne + u.output_tokens * p.ut) / 1e6 + sokningar * SOKNING;
  return { steg, modell, in: inne, ut: u.output_tokens, sokningar, kostnad };
}

/** Ett steg som tagits upp flera gånger blir en rad. */
export function summera(steg: Steg[]): Steg[] {
  const ut = new Map<string, Steg>();
  for (const s of steg) {
    const f = ut.get(s.steg);
    if (!f) ut.set(s.steg, { ...s });
    else {
      f.in += s.in;
      f.ut += s.ut;
      f.sokningar += s.sokningar;
      f.kostnad += s.kostnad;
    }
  }
  return [...ut.values()].map((s) => ({ ...s, kostnad: Math.round(s.kostnad * 10_000) / 10_000 }));
}
