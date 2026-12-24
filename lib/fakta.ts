/*
 * Säkra siffror till omvärldsbilden: kronan, styrräntan och fonderna själva.
 *
 * De hämtas ur öppna källor innan modellen börjar, så att sökningarna räcker till
 * det som bara finns i nyheterna. Rena funktioner utan nätverk; hämtningen ligger
 * i avanza.ts. Känns ett format inte igen kastas ett fel, och då utelämnas raden.
 */

export interface Observation {
  datum: string;
  varde: number;
}

const DAG = /^\d{4}-\d\d-\d\d$/;
const tal = (v: number, d = 1) => v.toFixed(d).replace('.', ',');
const medTecken = (v: number) => `${v < 0 ? '−' : '+'}${tal(Math.abs(v))} %`;
const dagarFore = (datum: string, n: number) =>
  new Date(Date.parse(`${datum}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

/** En dagsserie från Riksbanken, äldst först. */
export function tolkaSerie(svar: unknown): Observation[] {
  if (!Array.isArray(svar) || svar.length === 0) throw new Error('Okänt format på serien från Riksbanken.');
  return svar
    .map((o) => {
      if (typeof o?.date !== 'string' || !DAG.test(o.date) || typeof o.value !== 'number') {
        throw new Error('Okänt format på serien från Riksbanken.');
      }
      return { datum: o.date, varde: o.value };
    })
    .sort((a, b) => a.datum.localeCompare(b.datum));
}

/** Kursen nu, och hur den ändrats. En jämförelse som serien inte räcker till utelämnas. */
export function valutarad(namn: string, serie: Observation[]): string {
  const nu = serie[serie.length - 1];
  const senast = (t: string) => serie.filter((o) => o.datum <= t).pop();
  const ar = nu.datum.slice(0, 4);
  const jamfor = [
    ['en månad', senast(dagarFore(nu.datum, 30))],
    ['tre månader', senast(dagarFore(nu.datum, 91))],
    [`hittills ${ar}`, senast(`${Number(ar) - 1}-12-31`)],
  ] as const;
  const delar = jamfor.flatMap(([text, da]) =>
    da ? [`${medTecken((nu.varde / da.varde - 1) * 100)} ${text} (${tal(da.varde, 2)} kr ${da.datum})`] : [],
  );
  return `- ${namn}: ${tal(nu.varde, 2)} kr ${nu.datum}. ${delar.join(', ')}`;
}

export interface Rantebana {
  beslut: string;
  /** Kvartalets sista dag och snittet för kvartalet, i procent. */
  kvartal: Observation[];
}

/** Riksbankens senaste prognos för styrräntan. Varje tidigare prognos ligger i samma svar. */
export function tolkaRantebana(svar: unknown): Rantebana {
  const alla = (svar as { data?: { vintages?: unknown }[] })?.data?.[0]?.vintages;
  if (!Array.isArray(alla) || alla.length === 0) throw new Error('Okänt format på räntebanan.');
  const beslut = (v: { metadata?: { policy_round_end_dtm?: unknown } }) =>
    String(v?.metadata?.policy_round_end_dtm ?? '');
  const ny = alla.reduce((a, b) => (beslut(b) > beslut(a) ? b : a));
  if (!DAG.test(beslut(ny)) || !Array.isArray(ny.observations)) throw new Error('Okänt format på räntebanan.');
  return {
    beslut: beslut(ny),
    kvartal: tolkaSerie(ny.observations.map((o: { dt?: unknown; value?: unknown }) => ({ date: o?.dt, value: o?.value }))),
  };
}

export function ranterad(styrranta: Observation, bana: Rantebana | null, idag: string): string {
  const framat = bana?.kvartal.filter((k) => k.datum > idag).slice(0, 8) ?? [];
  const nu = `- Riksbankens styrränta: ${tal(styrranta.varde, 2)} % ${styrranta.datum}.`;
  return framat.length === 0
    ? nu
    : `${nu} Riksbankens egen prognos från ${bana!.beslut}, snitt per kvartal: ${framat
        .map((k) => `${k.datum.slice(0, 4)} kv${Number(k.datum.slice(5, 7)) / 3} ${tal(k.varde, 2)} %`)
        .join(', ')}`;
}

type Andel = { namn: string; andel: number };
export interface Fondfakta {
  isin: string;
  namn: string;
  datum: string;
  avgift: number | null;
  /** Procent i kronor, efter avgift. */
  utveckling: { text: string; procent: number }[];
  lander: Andel[];
  sektorer: Andel[];
  innehav: Andel[];
}

const PERIODER = [
  ['developmentOneMonth', 'en månad'],
  ['developmentThreeMonths', 'tre månader'],
  ['developmentThisYear', 'hittills i år'],
  ['developmentOneYear', 'ett år'],
  ['developmentThreeYears', 'tre år'],
  ['developmentFiveYears', 'fem år'],
] as const;

/** Avanzas faktablad för en fond. */
export function tolkaFondfakta(svar: unknown): Fondfakta {
  const s = svar as Record<string, unknown>;
  const datum = typeof s?.navDate === 'string' ? s.navDate.slice(0, 10) : '';
  if (typeof s?.isin !== 'string' || typeof s.name !== 'string' || !DAG.test(datum)) {
    throw new Error('Okänt format på fondfakta från Avanza.');
  }
  const andelar = (v: unknown, n: number): Andel[] =>
    (Array.isArray(v) ? v : [])
      .flatMap((r) => (typeof r?.name === 'string' && typeof r.y === 'number' ? [{ namn: r.name, andel: r.y }] : []))
      .sort((a, b) => b.andel - a.andel)
      .slice(0, n);
  return {
    isin: s.isin,
    namn: s.name,
    datum,
    avgift: typeof s.productFee === 'number' ? s.productFee : null,
    utveckling: PERIODER.flatMap(([k, text]) => {
      const procent = s[k];
      return typeof procent === 'number' ? [{ text, procent }] : [];
    }),
    lander: andelar(s.countryChartData, 5),
    sektorer: andelar(s.sectorChartData, 5),
    innehav: andelar(s.holdingChartData, 8),
  };
}

export function fondrad(f: Fondfakta): string {
  const lista = (a: Andel[]) => a.map((x) => `${x.namn} ${tal(x.andel)} %`).join(', ');
  return [
    `- ${f.namn} (${f.isin}), kurs per ${f.datum}`,
    f.avgift !== null && `  Avgift per år: ${tal(f.avgift, 2)} %`,
    f.utveckling.length > 0 &&
      `  Utveckling i kronor efter avgift: ${f.utveckling.map((u) => `${u.text} ${medTecken(u.procent)}`).join(', ')}`,
    f.lander.length > 0 && `  Störst länder: ${lista(f.lander)}`,
    f.sektorer.length > 0 && `  Störst sektorer: ${lista(f.sektorer)}`,
    f.innehav.length > 0 && `  Störst innehav: ${lista(f.innehav)}`,
  ]
    .filter(Boolean)
    .join('\n');
}
