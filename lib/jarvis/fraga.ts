import { genomlysningstext } from '../marknad/tipsfraga.ts';

export const HOGST_TECKEN = 1_500;

/** Sidorna man kan fråga ifrån, så att "hur går det?" betyder något. */
const SIDOR: [string, string][] = [
  ['/foretag', 'Företag'],
  ['/kapital', 'Kapital'],
  ['/kvitton', 'Kvitton'],
  ['/kraft', 'Kraft, alltså träningen'],
];
export const sidnamn = (vag: string): string => SIDOR.find(([v]) => vag.startsWith(v))?.[1] ?? 'Hem';

export interface Jarvisfraga {
  id: string;
  /** Samtalet frågan hör till. */
  trad: string;
  fraga: string;
  sida: string;
  foretag?: string;
  genomlysning: string[];
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Kroppen kommer från webbläsaren. Bara kända fält går vidare. */
export function tolkaJarvisfraga(kropp: unknown): Jarvisfraga | null {
  const k = kropp as Record<string, unknown> | null;
  if (!k || typeof k.id !== 'string' || !UUID.test(k.id)) return null;
  const fraga = typeof k.fraga === 'string' ? k.fraga.trim() : '';
  if (!fraga || fraga.length > HOGST_TECKEN) return null;
  return {
    id: k.id,
    // En sida som öppnades före biblioteket skickar ingen tråd. Då blir frågan ett eget samtal.
    trad: typeof k.trad === 'string' && UUID.test(k.trad) ? k.trad : k.id,
    fraga,
    sida: sidnamn(typeof k.sida === 'string' ? k.sida : ''),
    foretag: typeof k.foretag === 'string' ? k.foretag : undefined,
    genomlysning: genomlysningstext(k.genom),
  };
}
