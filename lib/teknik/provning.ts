/**
 * En köpregel och en säljregel, provade på en kurshistorik. Ren kod.
 *
 * Beskedet räknas när en stapel stängt och affären görs till nästa stapels öppning, med
 * avgift åt båda hållen. Den som provar många regler hittar alltid en som passade just den
 * historiken. Därför delas tiden: `soka` väljer på den första delen och visar den andra.
 */
import { installt, verktyget, type Ljus, type Serie } from './verktyg.ts';

export interface Varde {
  /** `kurs`, `tal` eller ett verktygs id. */
  vad: string;
  linje?: string;
  p?: Record<string, number>;
  tal?: number;
}
export type Jamforelse = 'over' | 'under' | 'upp' | 'ner';
export interface Villkor {
  a: Varde;
  hur: Jamforelse;
  b: Varde;
}
export interface Regel {
  /** Alla måste stämma för ett köp. */
  kop: Villkor[];
  /** Ett räcker för att sälja. */
  salj: Villkor[];
  /** Säljer när kursen fallit så många procent från köpet. */
  stopp: number | null;
  /**
   * Säljer efter en uppgång och köper tillbaka efter ett fall, i procent. Räknas från lägsta
   * stängningen sedan köpet och högsta sedan försäljningen, så den går inte att skriva som
   * villkor. Börjar med pappret köpt, annars mäts väntan på det första fallet i stället för regeln.
   */
  swing?: { fall: number; uppgang: number };
}
/** Andel av beloppet per affär, courtage och spread tillsammans. En funktion får affärens värde, där starten är 100. */
export type Avgift = number | ((varde: number) => number);
export interface Affar {
  in: number;
  ut: number | null;
  inKurs: number;
  utKurs: number;
  /** Procent efter avgifter. En öppen affär räknas till sista stängningen. */
  vinst: number;
  varfor: 'regel' | 'stopp' | 'oppen';
}
export interface Matt {
  /** Procent över hela tiden, efter avgifter. */
  regel: number;
  behall: number;
  /** Största fallet från en topp, i procent. Negativt. */
  fall: number;
  behallFall: number;
  affarer: number;
  traffar: number;
  /** Andel av tiden som pengarna var placerade, 0 till 1. */
  inne: number;
  /** Allt som betalats i avgifter, när starten är 100. */
  avgifter: number;
}
export interface Utfall extends Matt {
  lista: Affar[];
  /** Värdet av 100 vid varje stapel. */
  kurva: number[];
  behallKurva: number[];
}

/** En sökning läser samma linjer om och om igen. De räknas en gång per kurshistorik. */
const raknat = new WeakMap<Ljus[], Map<string, Record<string, Serie>>>();

function serien(l: Ljus[], v: Varde): Serie {
  if (v.vad === 'kurs') return l.map((x) => x.c);
  if (v.vad === 'tal') return l.map(() => v.tal ?? 0);
  const verktyg = verktyget(v.vad);
  if (!verktyg) throw new Error(`Okänt verktyg: ${v.vad}`);
  const p = installt(verktyg, v.p);
  const nyckel = `${v.vad}|${Object.values(p)}`;
  const minne = raknat.get(l) ?? new Map<string, Record<string, Serie>>();
  raknat.set(l, minne);
  const linjer = minne.get(nyckel) ?? verktyg.rakna(l, p);
  minne.set(nyckel, linjer);
  const ut = linjer[v.linje ?? verktyg.linjer[0].nyckel];
  if (!ut) throw new Error(`Okänd linje: ${v.vad} ${v.linje}`);
  // Kursen kan aldrig gå över ett högsta den själv är med i. Kanalen mäts därför till och med stapeln före.
  return v.vad === 'donchian' ? [null, ...ut.slice(0, -1)] : ut;
}

function galler(l: Ljus[], v: Villkor): boolean[] {
  const a = serien(l, v.a);
  const b = serien(l, v.b);
  const over = (i: number) => (a[i] === null || b[i] === null || a[i] === b[i] ? null : a[i]! > b[i]!);
  return l.map((_, i) => {
    const nu = over(i);
    if (nu === null) return false;
    if (v.hur === 'over') return nu;
    if (v.hur === 'under') return !nu;
    // En korsning kräver att den låg på andra sidan sist den inte låg precis på.
    let j = i - 1;
    while (j >= 0 && over(j) === null && a[j] !== null && b[j] !== null) j--;
    const fore = j < 0 ? null : over(j);
    return fore !== null && fore !== nu && nu === (v.hur === 'upp');
  });
}

export const fallet = (kurva: number[]): number => {
  let topp = -Infinity;
  let varst = 0;
  for (const v of kurva) {
    topp = Math.max(topp, v);
    varst = Math.min(varst, v / topp - 1);
  }
  return varst * 100;
};

export function prova(l: Ljus[], r: Regel, avgift: Avgift, fran = 0, till = l.length): Utfall {
  const kop = r.kop.map((v) => galler(l, v));
  const salj = r.salj.map((v) => galler(l, v));
  const lista: Affar[] = [];
  const kurva: number[] = [];
  let kontant = 100;
  let andelar = 0;
  let inne = 0;
  let avgifter = 0;
  let nu: Affar | null = null;
  const andel = typeof avgift === 'number' ? () => avgift : avgift;
  /** Det som är kvar av varje krona efter köpets avgift. */
  let efterKop = 1;
  let hogst = -Infinity;
  let lagst = Infinity;
  const vinsten = (a: Affar, kurs: number, varde: number) => ((kurs * (1 - andel(varde)) * efterKop) / a.inKurs - 1) * 100;
  const kopa = (kurs: number, i: number) => {
    efterKop = 1 - andel(kontant);
    avgifter += kontant * (1 - efterKop);
    andelar = (kontant * efterKop) / kurs;
    kontant = 0;
    nu = { in: i, ut: null, inKurs: kurs, utKurs: kurs, vinst: 0, varfor: 'oppen' };
    lista.push(nu);
    lagst = Infinity;
  };
  const stang = (kurs: number, i: number, varfor: Affar['varfor']) => {
    const varde = andelar * kurs;
    kontant = varde * (1 - andel(varde));
    avgifter += varde - kontant;
    andelar = 0;
    Object.assign(nu!, { ut: i, utKurs: kurs, varfor, vinst: vinsten(nu!, kurs, varde) });
    nu = null;
    hogst = -Infinity;
  };
  const vill = {
    salja: (j: number) => salj.some((s) => s[j]) || (r.swing !== undefined && l[j].c >= lagst * (1 + r.swing.uppgang / 100)),
    kopa: (j: number) =>
      r.swing ? l[j].c <= hogst * (1 - r.swing.fall / 100) : kop.length > 0 && kop.every((k) => k[j]) && !salj.some((s) => s[j]),
  };
  if (r.swing && fran < till) kopa(l[fran].o, fran);
  for (let i = fran; i < till; i++) {
    // Beskedet kom när förra stapeln stängde.
    const j = i - 1;
    if (j >= fran) {
      if (nu && vill.salja(j)) stang(l[i].o, i, 'regel');
      else if (!nu && vill.kopa(j)) kopa(l[i].o, i);
    }
    if (nu && r.stopp !== null) {
      const grans: number = (nu as Affar).inKurs * (1 - r.stopp / 100);
      // Öppnar kursen under stoppen får man öppningen, inte stoppen.
      if (l[i].l <= grans) stang(Math.min(grans, l[i].o), i, 'stopp');
    }
    hogst = Math.max(hogst, l[i].c);
    lagst = Math.min(lagst, l[i].c);
    if (nu) inne++;
    kurva.push(nu ? andelar * l[i].c : kontant);
  }
  const sist = nu as Affar | null;
  if (sist) {
    sist.utKurs = l[till - 1].c;
    sist.vinst = vinsten(sist, sist.utKurs, andelar * sist.utKurs);
  }
  const bas = l[fran]?.o;
  const behallKurva = l.slice(fran, till).map((x) => (x.c / bas) * 100 * (1 - andel(100)));
  return {
    lista,
    kurva,
    behallKurva,
    regel: (kurva.at(-1) ?? 100) - 100,
    behall: (behallKurva.at(-1) ?? 100) - 100,
    fall: fallet(kurva),
    behallFall: fallet(behallKurva),
    affarer: lista.length,
    traffar: lista.filter((a) => a.vinst > 0).length,
    inne: inne / Math.max(1, till - fran),
    avgifter,
  };
}

/* Fönstren --------------------------------------------------------------- */

const kurs: Varde = { vad: 'kurs' };
const med = (vad: string, n: number, linje?: string): Varde => ({ vad, linje, p: { n } });

/** Regler som bara har två tal att vrida på: hur långt köpet och säljet tittar bakåt. */
export const FONSTER = {
  utbrott: {
    namn: 'Utbrott',
    om: 'Köp när kursen stänger över sitt högsta på K staplar. Sälj när den stänger under sitt lägsta på S staplar.',
    regel: (k: number, s: number): Regel => ({
      kop: [{ a: kurs, hur: 'over', b: med('donchian', k, 'topp') }],
      salj: [{ a: kurs, hur: 'under', b: med('donchian', s, 'botten') }],
      stopp: null,
    }),
  },
  trend: {
    namn: 'Trend',
    om: 'Köp när kursen ligger över snittet av K staplar. Sälj när den ligger under snittet av S staplar.',
    regel: (k: number, s: number): Regel => ({
      kop: [{ a: kurs, hur: 'over', b: med('sma', k) }],
      salj: [{ a: kurs, hur: 'under', b: med('sma', s) }],
      stopp: null,
    }),
  },
  rekyl: {
    namn: 'Rekyl',
    om: 'Köp när RSI på K staplar är under 30. Sälj när RSI på S staplar är över 60.',
    regel: (k: number, s: number): Regel => ({
      kop: [{ a: med('rsi', k), hur: 'under', b: { vad: 'tal', tal: 30 } }],
      salj: [{ a: med('rsi', s), hur: 'over', b: { vad: 'tal', tal: 60 } }],
      stopp: null,
    }),
  },
  swing: {
    namn: 'Swing',
    om: 'Börjar med pappret köpt. Sälj när kursen stigit S procent från sin lägsta stängning sedan köpet. Köp tillbaka när den fallit K procent från sin högsta sedan försäljningen.',
    regel: (k: number, s: number): Regel => ({ kop: [], salj: [], stopp: null, swing: { fall: k, uppgang: s } }),
  },
} as const;
export type Fonstertyp = keyof typeof FONSTER;
export const LANGDER = [5, 10, 20, 40, 60, 100, 150, 200] as const;
/** Procent upp och ner för swing. */
export const PROCENT = [3, 5, 7, 10, 15, 20] as const;
/** Så många staplar måste provet ha för att en svängning ska hinna hända. */
const MINSTA_PROV = 60;
/** Så stor del av tiden som reglerna väljs på. Resten är provet. */
export const VALDEL = 0.65;

export interface Sokning {
  /** En ruta per köp- och säljfönster, i samma ordning som LANGDER eller PROCENT. */
  rutor: { k: number; s: number; val: Matt; prov: Matt }[];
  bast: { k: number; s: number; val: Matt; prov: Matt } | null;
  /** Var provet börjar. */
  delning: number;
  /** Bästa rutans plats i provet, 1 är bäst. */
  platsIProvet: number;
}

/** Provar alla par av fönster. Den bästa väljs på första delen av tiden och mäts på den andra. */
export function soka(l: Ljus[], typ: Fonstertyp, avgift: Avgift, stopp: number | null = null): Sokning | null {
  const delning = Math.floor(l.length * VALDEL);
  // Det längsta fönstret ska hinna fyllas flera gånger om i varje del.
  const prov = l.length - delning;
  const langder: number[] = typ === 'swing' ? (prov < MINSTA_PROV ? [] : [...PROCENT]) : LANGDER.filter((n) => n * 2 < prov);
  if (langder.length < 3) return null;
  const matt = ({ lista: _l, kurva: _k, behallKurva: _b, ...m }: Utfall): Matt => m;
  const rutor = langder.flatMap((k) =>
    langder.map((s) => {
      const r = { ...FONSTER[typ].regel(k, s), stopp };
      return { k, s, val: matt(prova(l, r, avgift, 0, delning)), prov: matt(prova(l, r, avgift, delning)) };
    }),
  );
  const handlade = rutor.filter((r) => r.val.affarer > 0);
  const bast = handlade.length ? handlade.reduce((a, b) => (b.val.regel > a.val.regel ? b : a)) : null;
  return { rutor, bast, delning, platsIProvet: bast ? 1 + rutor.filter((r) => r.prov.regel > bast.prov.regel).length : 0 };
}
