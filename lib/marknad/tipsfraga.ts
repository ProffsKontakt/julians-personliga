import type { Papper, Slag } from './papper';

/** Det appen frågar med: portföljen i andelar och tre val. Aldrig kronor. */
export interface Tipsval {
  slag: Slag | 'bada';
  horisont: '2' | '5' | '10';
  risk: 'lag' | 'medel' | 'hog';
}

export interface Tipsfraga {
  slag: Tipsval['slag'];
  /** Portföljen och valen, färdiga att visa för modellen. */
  text: string;
}

const HORISONT = { '2': 'minst två år', '5': 'minst fem år', '10': 'tio år eller längre' } as const;
const RISK = {
  lag: 'låg: hellre små svängningar än högsta möjliga avkastning',
  medel: 'medel: tål att portföljen faller en femtedel',
  hog: 'hög: tål att portföljen halveras på vägen',
} as const;

const andel = (v: unknown): number | null => (typeof v === 'number' && v >= 0 && v <= 1.001 ? v : null);
const rad = (v: unknown, langd = 80): string | null =>
  typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, langd) : null;
const procent = (v: number) => `${(v * 100).toFixed(1).replace('.', ',')} %`;

/** Kroppen kommer från webbläsaren. Bara kända fält går vidare till modellen. */
export function tolkaFraga(kropp: unknown): Tipsfraga | null {
  const k = kropp as { innehav?: unknown; sektorer?: unknown; lander?: unknown; val?: Partial<Tipsval> } | null;
  const val = k?.val;
  if (!val || !['fond', 'aktie', 'bada'].includes(val.slag ?? '')) return null;
  if (!(val.horisont! in HORISONT) || !(val.risk! in RISK) || !Array.isArray(k.innehav)) return null;

  const innehav = k.innehav.slice(0, 40).flatMap((h) => {
    const namn = rad(h?.namn);
    const a = andel(h?.andel);
    return namn && a !== null ? [`- ${namn} · ${rad(h.sort, 10) ?? 'okänt'} · ${procent(a)} · ${rad(h.valuta, 3) ?? ''}`] : [];
  });
  const fordelning = (v: unknown) =>
    (Array.isArray(v) ? v : [])
      .slice(0, 12)
      .flatMap((d) => {
        const namn = rad(d?.namn, 40);
        const a = andel(d?.andel);
        return namn && a !== null ? [`${namn} ${procent(a)}`] : [];
      })
      .join(', ');
  const sektorer = fordelning(k.sektorer);
  const lander = fordelning(k.lander);

  return {
    slag: val.slag!,
    text: [
      `Tidsram: ${HORISONT[val.horisont!]}. Risk: ${RISK[val.risk!]}.`,
      innehav.length ? `Portföljen, i andelar:\n${innehav.join('\n')}` : 'Portföljen är tom. Tipsen är de första köpen.',
      ...(sektorer ? [`Sektorer genom fonderna: ${sektorer}`] : []),
      ...(lander ? [`Länder genom fonderna: ${lander}`] : []),
    ].join('\n'),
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

/** En kandidat på en rad. Tal som saknas nämns inte. */
export function papperrad(p: Papper, idag: string): string {
  const tal = VISA.flatMap(([k, namn, enhet]) =>
    p.tal[k] === undefined ? [] : [`${namn} ${p.tal[k].toFixed(k === 'avgift' || k === 'sharpe' ? 2 : 1).replace('.', ',')}${enhet}`],
  );
  if (p.tal.borsvarde) tal.push(`börsvärde ${Math.round(p.tal.borsvarde / 1000)} mdkr`);
  if (p.rapport && p.rapport >= idag) tal.push(`rapport ${p.rapport}`);
  return `- id ${p.id} · ${p.namn} · ${p.slag}${p.land ? ` ${p.land}` : ''} · ${p.grupp} · ${p.valuta} · poäng ${p.poang} · ${tal.join(', ')}`;
}
