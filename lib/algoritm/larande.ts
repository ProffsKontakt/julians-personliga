import type { Ljus } from '../teknik/verktyg.ts';
import { dagarMellan, dagUr, resultat, TAK, type Post, type Valuta, type Vaxel } from './konto.ts';
import type { Skugga } from './skuggor.ts';

/*
 * Lär den sig? Ren räkning utan nät.
 *
 * Köpen är för få för att säga något på flera år. Därför sätter varje omgång betyg på alla aktier
 * den valde mellan, och betygen jämförs med världsindex. Poängen utan modell mäts på samma aktier,
 * samma dagar: slår modellen inte den är den inte värd sin kostnad.
 */

/** Dagar tills ett betyg mäts. Den mittersta styr hur mycket som får satsas. */
export const HORISONTER = [7, 28, 84] as const;
export type Horisont = (typeof HORISONTER)[number];
export const STYRANDE: Horisont = 28;

export const SKAL = ['rapport', 'vardering', 'trend', 'kvalitet', 'nyhet', 'risk'] as const;
export type Skal = (typeof SKAL)[number];
export const SKALNAMN: Record<Skal, string> = {
  rapport: 'rapport och prognos', vardering: 'värdering', trend: 'trend', kvalitet: 'kvalitet', nyhet: 'nyhet', risk: 'risk',
};

export interface Betyg {
  id: string;
  omgang: string;
  dag: string;
  papper: string;
  namn: string;
  valuta: Valuta;
  /** Hur troligt modellen trodde det var att aktien skulle slå världsindex, i procent. */
  sannolikhet: number;
  /** Poängen utan modell. */
  poang: number | null;
  /** Bara betygen efter sökningarna har ett skäl. */
  skal: Skal | null;
  /** Procentenheter mot världsindex. `null` tills tiden gått. */
  utfall: Record<Horisont, number | null>;
}

export interface Affarsfacit {
  post: string;
  utfall: 'slog_in' | 'slog_inte_in' | 'oklart';
  varfor: string;
  lardom: string;
  motIndex: number | null;
}

/** Så många aktier i en omgång krävs för att ordningen dem emellan ska betyda något. */
const MINST_I_OMGANG = 8;
/** Omgångar nära varandra mäter samma veckor. Bara skilda perioder räknas som nya försök. */
export const MINST_PERIODER = 3;
/** Så många räknas som toppen: bland dem som gick vidare, och bland alla i den breda granskningen. */
export const TOPP = { djup: 3, bred: 20 } as const;

const plus = (dag: string, n: number) => dagUr(Date.parse(dag) + n * 86_400_000);
const snitt = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const ellerNull = (v: number[]) => (v.length ? snitt(v) : null);

/**
 * Vad aktien gav mot världsindex, båda i dollar, från öppningen dagen efter betyget. Utan avgifter.
 * Slutade aktien handlas räknas den sista kursen, annars hade konkurserna försvunnit ur facit.
 */
export function matUtfall(l: Ljus[], index: Ljus[], vaxel: Vaxel, valuta: Valuta, dag: string, h: Horisont, idag: string): number | null {
  const in_ = l.find((x) => dagUr(x.t) > dag);
  if (!in_) return null;
  const forst = dagUr(in_.t);
  const slut = plus(forst, h);
  if (dagarMellan(dag, forst) > 10 || idag <= slut) return null;
  const till = (rad: Ljus[]) => rad.findLast((x) => dagUr(x.t) <= slut && dagUr(x.t) >= forst);
  const [ut, iIn, iUt] = [till(l), index.find((x) => dagUr(x.t) >= forst), till(index)];
  const senare = (rad: Ljus[]) => rad.some((x) => dagUr(x.t) > slut);
  if (!ut || !iIn || !iUt || !senare(index)) return null;
  // Källan kan ligga efter. Först efter en månad utan nya kurser är det säkert att aktien är borta.
  if (!senare(l) && dagarMellan(slut, idag) < 30) return null;
  const gav = (a: Ljus, b: Ljus, v: Valuta) => (b.c * vaxel(v, dagUr(b.t))) / (a.o * vaxel(v, dagUr(a.t))) - 1;
  return Math.round((gav(in_, ut, valuta) - gav(iIn, iUt, 'EUR')) * 10_000) / 100;
}

/** De utfall som går att mäta nu. Efter fyra månader ges de upp, annars frågas källan om dem för alltid. */
export const mogna = (b: Betyg, idag: string): Horisont[] =>
  HORISONTER.filter((h) => b.utfall[h] === null && dagarMellan(b.dag, idag) > h + 1 && dagarMellan(b.dag, idag) < h + 120);

function platser(v: number[]): number[] {
  const ordning = v.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const ut: number[] = new Array(v.length);
  for (let i = 0; i < ordning.length; ) {
    let j = i;
    while (j < ordning.length && ordning[j][0] === ordning[i][0]) j++;
    for (let k = i; k < j; k++) ut[ordning[k][1]] = (i + j - 1) / 2;
    i = j;
  }
  return ut;
}

/** Hur väl två ordningar stämmer: 1 är helt, 0 är slump och −1 är tvärtom. */
export function rangsamband(a: number[], b: number[]): number | null {
  const [x, y] = [platser(a), platser(b)];
  const [mx, my] = [snitt(x), snitt(y)];
  const s = (u: number[], mu: number, v: number[], mv: number) => u.reduce((k, ui, i) => k + (ui - mu) * (v[i] - mv), 0);
  const namnare = Math.sqrt(s(x, mx, x, mx) * s(y, my, y, my));
  return namnare === 0 ? null : s(x, mx, y, my) / namnare;
}

export interface Matning {
  betyg: number;
  perioder: number;
  /** Rangsambandet mellan betyg och utfall, i snitt per period. */
  samband: number | null;
  /** Hur många gånger större än slumpen sambandet är. Under två går det inte att skilja från tur. */
  styrka: number | null;
  sambandPoang: number | null;
  /** Snittet mot index för de aktier som stod högst. */
  topp: { modell: number | null; poang: number | null; alla: number | null };
  /** Andelen som slog index bland dem den trodde på, och bland dem den inte trodde på. */
  trodde: { antal: number; sagt: number; slog: number } | null;
  tvivlade: { antal: number; sagt: number; slog: number } | null;
  skal: { skal: Skal; antal: number; snitt: number }[];
}

export type Larande = Record<Horisont, Matning>;

function mat(alla: Betyg[], h: Horisont, topp: number): Matning {
  const matta = alla.filter((b) => b.utfall[h] !== null);
  const u = (b: Betyg) => b.utfall[h]!;
  const omgangar = [...Map.groupBy(matta, (b) => b.omgang).values()].filter((o) => o.length >= MINST_I_OMGANG);
  const forst = matta.reduce((a, b) => (b.dag < a ? b.dag : a), '9999');

  const perPeriod = (varde: (o: Betyg[]) => number | null) => {
    const p = new Map<number, number[]>();
    for (const o of omgangar) {
      const v = varde(o);
      const nr = Math.floor(dagarMellan(forst, o[0].dag) / h);
      if (v !== null) p.set(nr, [...(p.get(nr) ?? []), v]);
    }
    return [...p.values()].map(snitt);
  };
  const samband = perPeriod((o) => rangsamband(o.map((b) => b.sannolikhet), o.map(u)));
  const medPoang = (o: Betyg[]) => o.filter((b) => b.poang !== null);
  const m = ellerNull(samband);
  const spridning = m !== null && samband.length > 1 ? Math.sqrt(samband.reduce((a, x) => a + (x - m) ** 2, 0) / (samband.length - 1)) : 0;
  const hogst = (o: Betyg[], pa: (b: Betyg) => number) =>
    snitt(o.toSorted((a, b) => pa(b) - pa(a) || a.papper.localeCompare(b.papper)).slice(0, topp).map(u));
  const andel = (rader: Betyg[]) =>
    rader.length === 0 ? null : { antal: rader.length, sagt: snitt(rader.map((b) => b.sannolikhet)), slog: (rader.filter((b) => u(b) > 0).length / rader.length) * 100 };

  return {
    betyg: matta.length,
    perioder: perPeriod(() => 0).length,
    samband: m,
    styrka: m !== null && spridning > 0 ? m / (spridning / Math.sqrt(samband.length)) : null,
    sambandPoang: ellerNull(perPeriod((o) => (medPoang(o).length < MINST_I_OMGANG ? null : rangsamband(medPoang(o).map((b) => b.poang!), medPoang(o).map(u))))),
    topp: {
      modell: ellerNull(perPeriod((o) => hogst(o, (b) => b.sannolikhet))),
      poang: ellerNull(perPeriod((o) => (medPoang(o).length < topp ? null : hogst(medPoang(o), (b) => b.poang!)))),
      alla: ellerNull(perPeriod((o) => snitt(o.map(u)))),
    },
    trodde: andel(matta.filter((b) => b.sannolikhet >= 55)),
    tvivlade: andel(matta.filter((b) => b.sannolikhet <= 45)),
    skal: SKAL.flatMap((s) => {
      const r = matta.filter((b) => b.skal === s && b.sannolikhet >= 55);
      return r.length ? [{ skal: s, antal: r.length, snitt: snitt(r.map(u)) }] : [];
    }).sort((a, b) => b.snitt - a.snitt),
  };
}

export const larandet = (alla: Betyg[], topp: number = TOPP.djup): Larande => ({ 7: mat(alla, 7, topp), 28: mat(alla, 28, topp), 84: mat(alla, 84, topp) });

/**
 * Hur mycket en aktie får ta av kontot. Det här är självrättningen som modellen inte kan prata bort:
 * håller inte betygen blir köpen mindre, vad den än tycker om sina egna idéer.
 */
export function aktietaket(l: Larande): { tak: number; varfor: string } {
  const { perioder, samband, styrka } = l[STYRANDE];
  if (perioder < MINST_PERIODER || samband === null) return { tak: TAK.aktie, varfor: `Betygen är mätta i ${perioder} av de ${MINST_PERIODER} perioder om fyra veckor som krävs. Tills dess gäller det vanliga taket.` };
  if (samband <= 0) return { tak: TAK.aktie / 2, varfor: 'Aktierna med höga betyg har inte gått bättre än de med låga. Taket är halverat tills det ändras.' };
  if ((styrka ?? 0) < 1) return { tak: TAK.aktie * 0.75, varfor: 'Aktierna med höga betyg har gått bättre, men så lite att det kan vara tur. Taket är sänkt med en fjärdedel.' };
  return { tak: TAK.aktie, varfor: 'Aktierna med höga betyg har gått bättre än de med låga. Det vanliga taket gäller.' };
}

/** Affärens resultat efter avgifter minus världsindex under samma dagar. */
export function motIndex(p: Post, index: Ljus[], vaxel: Vaxel): number | null {
  const a = index.find((x) => dagUr(x.t) >= p.kopDag!);
  const b = index.findLast((x) => dagUr(x.t) <= p.saljDag!);
  if (!a || !b || b.t < a.t) return null;
  const gav = (b.c * vaxel('EUR', dagUr(b.t))) / (a.o * vaxel('EUR', dagUr(a.t))) - 1;
  return Math.round((resultat(p) - gav * 100) * 100) / 100;
}

/** Rätt av rätt skäl är skicklighet. Rätt av fel skäl är tur, och det är den man lär sig fel av. */
export const omdome = (f: Affarsfacit): string => {
  if (f.motIndex === null || f.utfall === 'oklart') return 'Går inte att säga';
  const slog = f.motIndex > 0;
  if (f.utfall === 'slog_in') return slog ? 'Rätt av rätt skäl' : 'Tesen slog in, men affären förlorade mot index';
  return slog ? 'Tur: tesen slog inte in' : 'Fel tes';
};

const tal = (v: number, d = 1) => v.toLocaleString('sv-SE', { maximumFractionDigits: d });
const pe = (v: number | null) => (v === null ? 'okänt' : `${v > 0 ? '+' : ''}${tal(v)} procentenheter`);

/** Det modellen får läsa om sina egna betyg. Krypto får aldrig betyg, så inga sådana kurser finns med. */
export function larandetext(l: Larande, lardomar: string[], topp: 'tre' | 'tjugo' = 'tre'): string {
  const rader = HORISONTER.flatMap((h) => {
    const m = l[h];
    if (m.perioder === 0) return [];
    const { modell, poang, alla } = m.topp;
    const grupp = (g: Matning['trodde'], ord: string) => (g ? ` ${ord} (${g.antal} st, du sa ${tal(g.sagt, 0)} %) slog ${tal(g.slog, 0)} % index.` : '');
    return [
      `Efter ${h} dagar, ${m.betyg} betyg i ${m.perioder} ${m.perioder === 1 ? 'period' : 'skilda perioder'}: dina ${topp} högsta gav ${pe(modell)} mot index, poängens ${topp} högsta ${pe(poang)}, alla i snitt ${pe(alla)}.${grupp(m.trodde, 'Av dem du trodde på')}${grupp(m.tvivlade, 'Av dem du tvivlade på')}${m.perioder >= MINST_PERIODER && m.skal.length > 1 ? ` Bäst skäl: ${SKALNAMN[m.skal[0].skal]}, ${pe(m.skal[0].snitt)}. Sämst: ${SKALNAMN[m.skal.at(-1)!.skal]}, ${pe(m.skal.at(-1)!.snitt)}.` : ''}`,
    ];
  });
  return [
    ...(rader.length ? rader : ['Inga betyg är gamla nog att mäta än.']),
    ...(rader.length && l[STYRANDE].perioder < MINST_PERIODER ? ['Det är för få perioder för att säga något. Ändra ingenting på grund av siffrorna än.'] : []),
    ...(lardomar.length ? ['Lärdomar från avslutade affärer:', ...lardomar.map((x) => `- ${x}`)] : []),
  ].join('\n');
}

export interface Krav {
  text: string;
  nu: string;
  klart: boolean;
}

/** Skilda perioder om fyra veckor innan betygen kan sägas hålla. */
const KRAV_PERIODER = 6;
const KRAV_AVSLUT = 100;

/**
 * Vad som måste stämma innan riktiga pengar är värt att tala om. Allt räknas i kod och kraven är
 * satta innan något är känt. Betygen och skuggkontona är med för att de samlar underlag fortare än kontot.
 */
export function kraven(
  l: Larande,
  skuggor: Skugga[] | null,
  kontot: { utveckling: number; index: number; indexFall: number; avslutade: number },
): Krav[] {
  const m = l[STYRANDE];
  const s = (id: string) => skuggor?.find((x) => x.id === id);
  const [lugn, poang, slump] = [s('modell-lugn'), s('bred-poang'), s('bred-slump')];
  const avslut = Math.max(kontot.avslutade, ...['modell-lugn', 'bred-lugn', 'bred-snabb'].map((id) => s(id)?.avslutade ?? 0));
  const p = (v: number) => `${tal(v)} %`;
  return [
    {
      text: `Betygen håller i minst ${KRAV_PERIODER} skilda perioder om fyra veckor, och tydligare än slumpen.`,
      nu: m.perioder === 0 ? 'Inget är mätt än.' : `${m.perioder} av ${KRAV_PERIODER} perioder.${m.styrka === null ? '' : ` Styrkan är ${tal(m.styrka)}, och ska vara minst 2.`}`,
      klart: m.perioder >= KRAV_PERIODER && (m.styrka ?? 0) >= 2,
    },
    {
      text: `Minst ${KRAV_AVSLUT} avslutade affärer på kontot eller på ett av modellens skuggkonton.`,
      nu: `${avslut} av ${KRAV_AVSLUT}.`,
      klart: avslut >= KRAV_AVSLUT,
    },
    {
      text: 'Kontot slår världsindex, med både avgifter och driftkostnad borträknade.',
      nu: `${p(kontot.utveckling)} mot ${p(kontot.index)}.`,
      klart: kontot.utveckling > kontot.index,
    },
    {
      text: 'Skuggkontot efter sökningarna slår index, poängen utan AI och slumpen.',
      nu: lugn && poang && slump ? `${p(lugn.utveckling)} mot ${p(lugn.index)}, ${p(poang.utveckling)} och ${p(slump.utveckling)}.` : 'Går inte att räkna än.',
      klart: !!lugn && !!poang && !!slump && lugn.avslutade > 0 && lugn.utveckling > Math.max(lugn.index, poang.utveckling, slump.utveckling),
    },
    {
      text: 'Börsen har fallit minst 10 % från en topp någon gång under tiden.',
      nu: `Största fallet hittills är ${p(Math.abs(kontot.indexFall))}.`,
      klart: kontot.indexFall <= -10,
    },
  ];
}

/** Påskdagen, för långfredagens skull. Gauss metod, för den gregorianska kalendern. */
function paskdagen(ar: number): number {
  const [a, b, c] = [ar % 19, Math.floor(ar / 100), ar % 100];
  const d = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const e = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - d - (c % 4)) % 7;
  const n = d + e - 7 * Math.floor((a + 11 * d + 22 * e) / 451) + 114;
  return Date.UTC(ar, Math.floor(n / 31) - 1, (n % 31) + 1);
}

/** Är någon av börserna i New York, Stockholm eller Frankfurt öppen? Alla är stängda samtidigt bara på de här dagarna. */
export function borsdag(dag: string): boolean {
  const t = Date.parse(dag);
  if (new Date(t).getUTCDay() % 6 === 0 || /-(01-01|12-25)$/.test(dag)) return false;
  return t !== paskdagen(Number(dag.slice(0, 4))) - 2 * 86_400_000;
}
