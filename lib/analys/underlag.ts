import { horisonttext, portfoljtext, tolkaHorisont } from '../marknad/tipsfraga.ts';
import type { Grupp } from './grupp.ts';
import { TYPER, type Analys, type Andel, type Papperstyp } from './tolka.ts';

/** Det modellen får läsa om pappret, och frågan från telefonen. */

export const HOGST_TECKEN = 1_500;

export interface Papperfraga {
  id: string;
  typ: Papperstyp;
  papper: string;
  fraga: string;
  /** Tråden som en följdfråga hör till. */
  foljer: string | null;
  /** Tidsram, portfölj och vad som redan ägs. Andelar, aldrig kronor. */
  person: string;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const andel = (v: unknown): number | null => (typeof v === 'number' && v >= 0 && v <= 1.001 ? v : null);
const tal = (v: number, d = 1) => v.toLocaleString('sv-SE', { maximumFractionDigits: d });

export const arPapper = (typ: unknown, id: unknown): boolean =>
  (TYPER as unknown[]).includes(typ) && typeof id === 'string' && /^\d{1,12}$/.test(id);

/** Kroppen kommer från webbläsaren. Bara kända fält går vidare. */
export function tolkaPapperfraga(kropp: unknown): Papperfraga | null {
  const k = kropp as Record<string, unknown> | null;
  if (!k || !arPapper(k.typ, k.papper)) return null;
  if (typeof k.id !== 'string' || !UUID.test(k.id)) return null;
  const fraga = typeof k.fraga === 'string' ? k.fraga.trim() : '';
  if (!fraga || fraga.length > HOGST_TECKEN) return null;
  const horisont = tolkaHorisont(k.horisont);
  const portfolj = portfoljtext(k, 'Portföljen är tom.');
  if (!horisont || portfolj === null) return null;
  const agd = (k.agd ?? {}) as { direkt?: unknown; fonder?: unknown };
  const [direkt, fonder] = [andel(agd.direkt) ?? 0, andel(agd.fonder) ?? 0];
  return {
    id: k.id,
    typ: k.typ as Papperstyp,
    papper: k.papper as string,
    fraga,
    foljer: typeof k.trad === 'string' && UUID.test(k.trad) ? k.trad : null,
    person: [
      `Tidsram: ${horisonttext(horisont)}.`,
      direkt + fonder > 0
        ? `Äger redan pappret: ${tal(direkt * 100)} % av portföljen direkt${fonder > 0 ? ` och minst ${tal(fonder * 100)} % genom fonder` : ''}.`
        : 'Äger inte pappret, så långt det går att se.',
      portfolj,
    ].join('\n'),
  };
}

const NAMN: [string, string, string][] = [
  ['avgift', 'Avgift per år', ' %'],
  ['pe', 'P/E', ''],
  ['evebit', 'EV/EBIT', ''],
  ['pb', 'P/B', ''],
  ['ps', 'P/S', ''],
  ['roe', 'Avkastning på eget kapital', ' %'],
  ['roce', 'Avkastning på sysselsatt kapital', ' %'],
  ['bruttomarginal', 'Bruttomarginal', ' %'],
  ['rorelsemarginal', 'Rörelsemarginal', ' %'],
  ['marginal', 'Vinstmarginal', ' %'],
  ['soliditet', 'Soliditet', ' %'],
  ['skuld', 'Nettoskuld mot EBITDA', ''],
  ['utdelning', 'Direktavkastning', ' %'],
  ['m1', 'Utveckling en månad', ' %'],
  ['m3', 'Utveckling tre månader', ' %'],
  ['iar', 'Utveckling i år', ' %'],
  ['ar1', 'Utveckling ett år', ' %'],
  ['ar3', 'Utveckling tre år', ' %'],
  ['ar5', 'Utveckling fem år', ' %'],
  ['ar10', 'Utveckling tio år', ' %'],
  ['svangning', 'Svängning per år', ' %'],
  ['sharpe', 'Sharpe', ''],
  ['beta', 'Beta', ''],
  ['blankning', 'Blankat', ' %'],
];

const TYPNAMN = { aktie: 'Aktie', etf: 'Börshandlad fond', fond: 'Fond' } as const;

/** Det säkraste talet för varje nyckel: listans för fonder, papprets egen sida för aktier. */
export const allaTal = (a: Analys, g: Grupp | null): Record<string, number> =>
  a.typ === 'fond' ? { ...a.tal, ...g?.tal } : { ...g?.tal, ...a.tal };

/** `teknik` är raderna ur `teknikrader()`, tomt när kurserna inte gick att läsa. */
export function pappersunderlag(a: Analys, g: Grupp | null, idag: string, teknik: string[] = []): string {
  const t = allaTal(a, g);
  const andelar = (rubrik: string, v: Andel[]) => (v.length ? [`${rubrik}: ${v.map((x) => `${x.namn} ${tal(x.andel)} %`).join(', ')}`] : []);
  const nyckeltal = NAMN.flatMap(([k, namn, enhet]) => {
    if (t[k] === undefined) return [];
    const mitt = g?.median[k];
    return [`- ${namn}: ${tal(t[k], 2)}${enhet}${mitt === undefined ? '' : ` (gruppens median ${tal(mitt, 2)}${enhet})`}`];
  });
  return [
    `# ${a.namn}`,
    `${TYPNAMN[a.typ]}${a.isin ? `, ISIN ${a.isin}` : ''}${a.plats ? `, ${a.plats}` : ''}. Dagens datum: ${idag}.`,
    `Kurs ${tal(a.kurs.senast, 2)} ${a.valuta}, ${a.kurs.dag}.`,
    ...(a.beskrivning ? [`Beskrivning: ${a.beskrivning.slice(0, 900)}`] : []),
    ...a.fakta.map(([k, v]) => `${k}: ${v}`),
    '',
    `## Nyckeltal${g ? `, mot ${g.antal} ${g.slag === 'fond' ? 'fonder' : 'bolag'} i gruppen ${g.namn}` : ''}`,
    ...(nyckeltal.length ? nyckeltal : ['Saknas.']),
    ...(a.typ === 'fond' ? [] : ['Utvecklingen är utan utdelningar.']),
    ...(g?.poang == null ? [] : [`Appens poäng: ${g.poang} av 100 i gruppen. Poängen sållar på siffror och är ingen prognos.`]),
    ...(g?.toppen.length
      ? [`Högst poäng i gruppen: ${g.toppen.map((p) => `${p.namn} ${p.poang}${p.avgift === undefined ? '' : ` (avgift ${tal(p.avgift, 2)} %)`}`).join(', ')}`]
      : []),
    ...(teknik.length ? ['', '## Läget i grafen', ...teknik] : []),
    ...(a.innehav.length + a.sektorer.length + a.lander.length
      ? ['', `## Innehåll${a.innehavPer ? ` per ${a.innehavPer}` : ''}`, ...andelar('Största innehav', a.innehav.slice(0, 15)), ...andelar('Sektorer', a.sektorer), ...andelar('Länder', a.lander)]
      : []),
    ...(a.handelser.length ? ['', '## Kommande', ...a.handelser.slice(0, 5).map((h) => `- ${h.datum} ${h.vad}`)] : []),
    ...(a.utdelningar.length ? [`Utdelningar: ${a.utdelningar.slice(0, 8).map((u) => `${u.datum} ${tal(u.belopp, 2)} ${u.valuta}`).join(', ')}`] : []),
    ...(a.rapporter.length
      ? [
          '',
          '## Rapporterna, sammanfattade av källan',
          ...a.rapporter.slice(0, 6).map((r, i) => `${r.period}: ${r.text}${i < 2 && r.punkter.length ? ` Punkter: ${r.punkter.join(' ')}` : ''}`),
        ]
      : []),
    ...(a.insyn
      ? [
          '',
          `## Insynsaffärer på börsen sedan ${a.insyn.fran}`,
          a.insyn.affarer.length === 0
            ? 'Inga.'
            : `Köpt för ${tal(a.insyn.kop / 1e6)} och sålt för ${tal(a.insyn.salj / 1e6)} miljoner ${a.insyn.valuta}. Senaste: ${a.insyn.affarer
                .slice(0, 6)
                .map((x) => `${x.datum} ${x.roll || 'insynsperson'} ${x.typ === 'kop' ? 'köpte' : 'sålde'} för ${tal(x.varde / 1e6, 2)}`)
                .join('; ')}.`,
        ]
      : []),
    ...(a.agare.length ? [`Största ägare: ${a.agare.slice(0, 6).map((x) => `${x.namn} ${tal(x.kapital)} % av kapitalet`).join(', ')}`] : []),
    ...(a.nyheter.length ? ['', '## Rubriker', ...a.nyheter.slice(0, 12).map((n) => `- ${n.datum} ${n.rubrik}`)] : []),
    ...(a.saknas.length ? ['', `Källan svarade inte om: ${a.saknas.join(', ')}.`] : []),
  ].join('\n');
}

/**
 * Tidigare frågor i den ordning modellen läser dem: andra frågor om pappret först,
 * och tråden som följs upp sist, så att "ditt förra svar" är det man läser på skärmen.
 * Båda listorna kommer senaste först.
 */
export function minnesordning<R extends { id: string }>(senaste: R[], traden: R[], hogst: number): R[] {
  const andra = senaste.filter((r) => !traden.some((t) => t.id === r.id)).slice(0, Math.max(0, hogst - traden.length));
  return [...traden, ...andra].reverse();
}
