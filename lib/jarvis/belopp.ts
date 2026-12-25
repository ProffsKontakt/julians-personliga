import { kr } from '../utils.ts';

/**
 * Kronor skickas aldrig till modellen. Den skriver i stället namnet på beloppet,
 * {{bolag.2026-11.ordervarde}}, och appen sätter in siffran när svaret visas.
 */
export type Belopp = Record<string, number>;

const NAMN = /\{\{\s*([\w.-]+)\s*\}\}(\s*(?:kr|kronor|SEK)(?!\p{L}))?/gu;
/** Ett namn som ännu inte strömmat klart. */
const HALVT = /\{\{?[^{}\n]{0,80}\}?$/;

export function fyllI(text: string, belopp: Belopp): string {
  return text
    .replace(NAMN, (_, namn: string) => (Object.hasOwn(belopp, namn) ? kr(belopp[namn]) : '(beloppet saknas)'))
    .replace(HALVT, '');
}

/** Bara beloppen som svaret använder, så att det visar samma siffror om ett år. */
export function anvanda(text: string, belopp: Belopp): Belopp {
  const namn = [...text.matchAll(NAMN)].map((m) => m[1]);
  return Object.fromEntries(namn.filter((n) => Object.hasOwn(belopp, n)).map((n) => [n, belopp[n]]));
}
