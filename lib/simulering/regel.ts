/**
 * En handelsregel testad bakåt i tiden. Ren räkning, så att den går att pröva utan källan.
 *
 * Regeln bestämdes innan den kördes på riktiga kurser, och ska inte putsas efter
 * resultatet. Den som ändrar tills kurvan ser bra ut har bara beskrivit historien.
 */
export const REGEL = {
  /** Fonden ägs när kursen ligger över snittet av så här många månadsslut. */
  manader: 10,
  /** Courtage, växling och skillnaden mellan köp- och säljkurs, av det som handlas. */
  kostnad: 0.005,
  /** Kurserna hämtas härifrån, så att även den längsta trenden går att räkna från start. */
  hamtas: '1997-10-01',
  start: '1999-01-04',
  /** Åren härifrån är slutprovet. */
  prov: '2017-01-01',
} as const;

/** Breda, gamla fonder, så att både it-kraschen och finanskrisen kommer med. */
export const FONDER = [
  { id: 'VFINX', namn: 'USA', index: 0.5 },
  { id: 'VEURX', namn: 'Europa', index: 0.35 },
  { id: 'VPACX', namn: 'Japan och Australien', index: 0.15 },
  { id: 'VEIEX', namn: 'Tillväxtmarknader', index: 0 },
  { id: 'VFITX', namn: 'Amerikanska statsobligationer', index: 0 },
] as const;

/** Samma regel med andra längder. Skiljer de sig mycket var det tur, inte regeln. */
export const LANGDER = [6, 8, 10, 12, 14] as const;

export type Dagskurs = [datum: string, kurs: number];
export type Periodnamn = 'prov' | 'fore' | 'allt';
export type Utfall = { perAr: number; varstaFall: number };

export interface Simulering {
  fran: string;
  till: string;
  perioder: Record<Periodnamn, { fran: string; regel: Utfall; index: Utfall; utanRegel: Utfall }>;
  langder: { manader: number; fore: number; prov: number }[];
  /** Månadsslut. Värdet av 100 kronor från starten. */
  kurva: { datum: string; regel: number; index: number }[];
  bytenPerAr: number;
  kostnadPerAr: number;
  /** Det regeln säger efter det senaste hela månadsslutet. */
  lage: { datum: string; fonder: { namn: string; ager: boolean; avstand: number }[] };
}

export interface Marknad {
  datum: string[];
  /** Per fond, i dollar och med utdelningarna inräknade. */
  dollar: number[][];
  kronor: number[][];
  /** Platsen för varje månads sista handelsdag. Den pågående månaden är inte med. */
  slut: number[];
}

/** Lägger fondernas dagar på samma rad och räknar om till kronor. */
export function marknaden(kurser: Dagskurs[][], usd: Dagskurs[]): Marknad {
  const karta = kurser.map((k) => new Map(k));
  const datum = kurser[0].map(([d]) => d).filter((d) => karta.every((k) => k.has(d)));
  const dollar = karta.map((k) => datum.map((d) => k.get(d)!));

  let j = -1;
  const vaxel = datum.map((d) => {
    while (j + 1 < usd.length && usd[j + 1][0] <= d) j++;
    return j < 0 ? NaN : usd[j][1];
  });
  return {
    datum,
    dollar,
    kronor: dollar.map((s) => s.map((v, i) => v * vaxel[i])),
    slut: datum.flatMap((d, i) => (i + 1 < datum.length && datum[i + 1].slice(0, 7) !== d.slice(0, 7) ? [i] : [])),
  };
}

/** Hur långt över snittet kursen låg vid ett månadsslut. Bara det som var känt då. */
export function avstand(serie: number[], slut: number[], nr: number, manader: number): number {
  if (nr + 1 < manader) throw new Error('För få månader för att räkna trenden.');
  const snitt = slut.slice(nr + 1 - manader, nr + 1).reduce((s, i) => s + serie[i], 0) / manader;
  return serie[slut[nr]] / snitt - 1;
}

interface Korning {
  varde: number[];
  byten: number;
  kostnad: number;
}

/**
 * Hundra kronor från startdagen. `mal` får månadsslutets nummer och svarar med
 * andelarna. Handeln sker till stängningen dagen EFTER, aldrig till den kurs som
 * gav beskedet. Det som inte är placerat ligger som kontanter utan ränta.
 */
function kor(m: Marknad, start: number, mal: (nr: number) => number[] | null): Korning {
  let kontanter = 100;
  let antal = m.kronor.map(() => 0);
  let forra: number[] | null = null;
  const ut: Korning = { varde: [], byten: 0, kostnad: 0 };
  let nr = m.slut.findIndex((i) => i === start - 1);
  if (nr < 0) throw new Error('Testet måste börja den första handelsdagen i en månad.');

  for (let i = start; i < m.datum.length; i++) {
    const pris = m.kronor.map((s) => s[i]);
    let totalt = kontanter + antal.reduce((s, a, f) => s + a * pris[f], 0);
    if (m.slut[nr] === i - 1) {
      const andelar = mal(nr);
      if (andelar) {
        const handlat = andelar.reduce((s, w, f) => s + Math.abs(w * totalt - antal[f] * pris[f]), 0);
        const avgift = handlat * REGEL.kostnad;
        ut.kostnad += avgift / totalt;
        totalt -= avgift;
        antal = andelar.map((w, f) => (w * totalt) / pris[f]);
        kontanter = totalt * (1 - andelar.reduce((s, w) => s + w, 0));
        if (forra) ut.byten += andelar.filter((w, f) => w > 0 !== forra![f] > 0).length;
        forra = andelar;
      }
      nr++;
    }
    ut.varde.push(totalt);
  }
  return ut;
}

const ar = (fran: string, till: string) => (Date.parse(till) - Date.parse(fran)) / (365.25 * 86_400_000);

/** Avkastning per år och det värsta fallet från en topp, räknat på varje dag. */
export function utfall(varde: number[], datum: string[], bas = varde[0]): Utfall {
  let topp = bas;
  let varsta = 0;
  for (const v of varde) {
    topp = Math.max(topp, v);
    varsta = Math.min(varsta, v / topp - 1);
  }
  return { perAr: ((varde.at(-1)! / bas) ** (1 / ar(datum[0], datum.at(-1)!)) - 1) * 100, varstaFall: varsta * 100 };
}

export function simulera(m: Marknad): Simulering {
  const start = m.datum.findIndex((d) => d >= REGEL.start);
  const n = FONDER.length;
  const medRegel = (manader: number) =>
    kor(m, start, (nr) => m.dollar.map((s) => (avstand(s, m.slut, nr, manader) > 0 ? 1 / n : 0)));

  const regel = medRegel(REGEL.manader);
  // Världsindex: länderna väger som de gjorde 1999 och får sedan växa fritt, som i ett index.
  let kopt = false;
  const index = kor(m, start, () => {
    if (kopt) return null;
    kopt = true;
    return FONDER.map((f) => f.index);
  });
  const utanRegel = kor(m, start, () => FONDER.map(() => 1 / n));

  const datum = m.datum.slice(start);
  // Slutprovet utgår från värdet den sista dagen före.
  const grans = datum.findIndex((d) => d >= REGEL.prov) - 1;
  const del = (k: Korning, p: Periodnamn): Utfall =>
    p === 'prov'
      ? utfall(k.varde.slice(grans), datum.slice(grans))
      : p === 'fore'
        ? utfall(k.varde.slice(0, grans + 1), datum.slice(0, grans + 1), 100)
        : utfall(k.varde, datum, 100);
  const period = (p: Periodnamn) => ({
    fran: p === 'prov' ? datum[grans] : datum[0],
    regel: del(regel, p),
    index: del(index, p),
    utanRegel: del(utanRegel, p),
  });

  const ars = ar(datum[0], datum.at(-1)!);
  const senast = m.slut.length - 1;
  const punkter = [...m.slut.filter((i) => i >= start).map((i) => i - start), datum.length - 1];
  return {
    fran: datum[0],
    till: datum.at(-1)!,
    perioder: { prov: period('prov'), fore: period('fore'), allt: period('allt') },
    langder: LANGDER.map((manader) => {
      const k = medRegel(manader);
      return { manader, fore: del(k, 'fore').perAr, prov: del(k, 'prov').perAr };
    }),
    kurva: [...new Set([0, ...punkter])].map((i) => ({ datum: datum[i], regel: regel.varde[i], index: index.varde[i] })),
    bytenPerAr: regel.byten / ars,
    kostnadPerAr: (regel.kostnad / ars) * 100,
    lage: {
      datum: m.datum[m.slut[senast]],
      fonder: m.dollar.map((s, f) => {
        const a = avstand(s, m.slut, senast, REGEL.manader);
        return { namn: FONDER[f].namn, ager: a > 0, avstand: a * 100 };
      }),
    },
  };
}

/** Källans tabell. En lucka eller ett orimligt hopp är ett fel hos källan, och då räknas inget. */
export function tolkaKurser(csv: string, fran: string): Dagskurs[] {
  const [rubrik, ...rader] = csv.trim().split(/\r?\n/);
  const kol = rubrik.split(',');
  const d = kol.indexOf('date');
  const v = kol.indexOf('adjClose');
  if (d < 0 || v < 0) throw new Error('Okänt format på kurserna.');
  const ut = rader.map((r): Dagskurs => {
    const f = r.split(',');
    return [f[d].slice(0, 10), Number(f[v])];
  });
  if (ut.length === 0 || ut[0][0] > fran) throw new Error('Kurserna börjar för sent.');
  ut.forEach(([datum, kurs], i) => {
    if (!/^\d{4}-\d\d-\d\d$/.test(datum) || !(kurs > 0) || !Number.isFinite(kurs)) throw new Error(`Oläslig kurs ${datum}.`);
    if (i === 0) return;
    const [fd, fk] = ut[i - 1];
    const dagar = (Date.parse(datum) - Date.parse(fd)) / 86_400_000;
    // Börsen var stängd i sju dagar efter den 11 september 2001. Det är det längsta.
    if (dagar <= 0 || dagar > 10) throw new Error(`Lucka i kurserna före ${datum}.`);
    if (Math.abs(kurs / fk - 1) > 0.25) throw new Error(`Orimligt hopp i kurserna ${datum}.`);
  });
  return ut;
}
