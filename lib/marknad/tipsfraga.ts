import type { Papper, Slag } from './papper';

/** Det appen frågar med: portföljen i andelar och tre val. Aldrig kronor. */
export interface Tipsval {
  slag: Slag | 'bada';
  /** År tills pengarna tidigast och senast behövs. HORISONT_MAX betyder så länge eller mer. */
  horisont: [number, number];
  risk: 'lag' | 'medel' | 'hog';
}

export interface Tipsfraga {
  slag: Tipsval['slag'];
  /** Portföljen och valen, färdiga att visa för modellen. */
  text: string;
}

export const HORISONT_MIN = 1;
export const HORISONT_MAX = 20;

/** "3 år", "2–5 år" eller "5 år eller mer". */
export function horisonttext([fran, till]: [number, number]): string {
  if (till >= HORISONT_MAX) return `${fran} år eller mer`;
  return fran === till ? `${fran} år` : `${fran}–${till} år`;
}

export function tolkaHorisont(v: unknown): [number, number] | null {
  if (!Array.isArray(v) || v.length !== 2 || !v.every(Number.isInteger)) return null;
  const [fran, till] = v as [number, number];
  return fran >= HORISONT_MIN && fran <= till && till <= HORISONT_MAX ? [fran, till] : null;
}
const RISK = {
  lag: 'låg: hellre små svängningar än högsta möjliga avkastning',
  medel: 'medel: tål att portföljen faller en femtedel',
  hog: 'hög: tål att portföljen halveras på vägen',
} as const;

const andel = (v: unknown): number | null => (typeof v === 'number' && v >= 0 && v <= 1.001 ? v : null);
const rad = (v: unknown, langd = 80): string | null =>
  typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, langd) : null;
const procent = (v: number) => `${(v * 100).toFixed(1).replace('.', ',')} %`;

/** Vad fonderna innehåller, i andelar av portföljen. */
export function genomlysningstext(kropp: unknown): string[] {
  const k = kropp as { sektorer?: unknown; lander?: unknown; bolag?: unknown } | null;
  const fordelning = (v: unknown) =>
    (Array.isArray(v) ? v : [])
      .slice(0, 12)
      .flatMap((d) => {
        const namn = rad(d?.namn, 40);
        const a = andel(d?.andel);
        return namn && a !== null ? [`${namn} ${procent(a)}`] : [];
      })
      .join(', ');
  const [sektorer, lander, bolag] = [k?.sektorer, k?.lander, k?.bolag].map(fordelning);
  return [
    ...(sektorer ? [`Sektorer genom fonderna: ${sektorer}`] : []),
    ...(lander ? [`Länder genom fonderna: ${lander}`] : []),
    ...(bolag ? [`Största bolagen genom fonderna, minst: ${bolag}`] : []),
  ];
}

/**
 * Portföljen i andelar, färdig att visa för modellen. Kroppen kommer från
 * webbläsaren, så bara kända fält går vidare. `null` när det inte är en lista.
 */
export function portfoljtext(kropp: unknown, tom: string): string | null {
  const k = kropp as { innehav?: unknown } | null;
  if (!Array.isArray(k?.innehav)) return null;
  const innehav = k.innehav.slice(0, 40).flatMap((h) => {
    const namn = rad(h?.namn);
    const a = andel(h?.andel);
    return namn && a !== null ? [`- ${namn} · ${rad(h.sort, 10) ?? 'okänt'} · ${procent(a)} · ${rad(h.valuta, 3) ?? ''}`] : [];
  });
  return [
    innehav.length ? `Portföljen, i andelar:\n${innehav.join('\n')}` : tom,
    ...genomlysningstext(kropp),
  ].join('\n');
}

export function tolkaFraga(kropp: unknown): Tipsfraga | null {
  const val = (kropp as { val?: Partial<Tipsval> } | null)?.val;
  if (!val || !['fond', 'aktie', 'bada'].includes(val.slag ?? '')) return null;
  const horisont = tolkaHorisont(val.horisont);
  const portfolj = portfoljtext(kropp, 'Portföljen är tom. Tipsen är de första köpen.');
  if (!horisont || !(val.risk! in RISK) || portfolj === null) return null;
  return {
    slag: val.slag!,
    text: `Tidsram: ${horisonttext(horisont)}. Pengarna kan behövas tidigast om ${horisont[0]} år. Risk: ${RISK[val.risk!]}.\n${portfolj}`,
  };
}

const VISA: [string, string, string][] = [
  ['avgift', 'avgift', ' %'],
  ['pe', 'P/E', ''],
  ['evebit', 'EV/EBIT', ''],
  ['pb', 'P/B', ''],
  ['roe', 'ROE', ' %'],
  ['roce', 'ROCE', ' %'],
  ['marginal', 'marginal', ' %'],
  ['skuld', 'nettoskuld/EBITDA', ''],
  ['utdelning', 'utdelning', ' %'],
  ['m1', '1 mån', ' %'],
  ['m3', '3 mån', ' %'],
  ['ar1', '1 år', ' %'],
  ['ar3', '3 år', ' %'],
  ['ar5', '5 år', ' %'],
  ['svangning', 'svängning', ' %'],
  ['sharpe', 'Sharpe', ''],
  ['blankning', 'blankning', ' %'],
];

/** En kandidat på en rad. Tal som saknas nämns inte. `utanPoang` är för den som ska jämföras med poängen och inte får se den. */
export function papperrad(p: Papper, idag: string, utanPoang = false): string {
  const tal = VISA.flatMap(([k, namn, enhet]) =>
    p.tal[k] === undefined ? [] : [`${namn} ${p.tal[k].toFixed(k === 'avgift' || k === 'sharpe' ? 2 : 1).replace('.', ',')}${enhet}`],
  );
  if (p.tal.borsvarde) tal.push(`börsvärde ${Math.round(p.tal.borsvarde / 1000)} mdkr`);
  if (p.rapport && p.rapport >= idag) tal.push(`rapport ${p.rapport}`);
  return `- id ${p.id} · ${p.namn} · ${p.slag}${p.land ? ` ${p.land}` : ''} · ${p.grupp} · ${p.valuta}${utanPoang ? '' : ` · poäng ${p.poang}`} · ${tal.join(', ')}`;
}
