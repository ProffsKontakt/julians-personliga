/**
 * Fonder och aktier att välja mellan: tolkning av källan, poäng och kortlista.
 * Ren kod utan nätverk. Hämtningen ligger i hamta.ts.
 *
 * Poängen är ett sätt att sålla tusentals papper, inte en prognos. Varje del är
 * papprets plats bland sina likar (0 sämst, 100 bäst), och delarna vägs ihop.
 * Saknas en del får pappret ingen poäng alls. En halv poäng hade sett hel ut.
 */

export type Slag = 'fond' | 'aktie';

export interface Papper {
  id: string;
  slag: Slag;
  namn: string;
  isin: string | null;
  /** Fondens kategori eller aktiens sektor: de som pappret jämförs med. */
  grupp: string;
  land: string | null;
  valuta: string;
  kurs: number;
  kursdag: string;
  /** Nästa rapport, för aktier. */
  rapport: string | null;
  /** Källans siffror. Ett tal som saknas finns inte med, det blir aldrig noll. */
  tal: Record<string, number>;
  poang: number | null;
  /** Delpoängen, med samma nycklar som VIKTER. */
  delar: Record<string, number>;
}

type Ra = Omit<Papper, 'poang' | 'delar'>;

export const VIKTER: Record<Slag, Record<string, number>> = {
  // Avgiften väger tyngst: den är det enda som är känt i förväg.
  fond: { avgift: 45, riskjusterat: 30, langsikt: 25 },
  aktie: { vardering: 30, kvalitet: 30, momentum: 25, stabilitet: 15 },
};

export const DELNAMN: Record<string, string> = {
  avgift: 'Låg avgift',
  riskjusterat: 'Avkastning för risken',
  langsikt: 'Avkastning tre och fem år',
  vardering: 'Billig mot vinsten',
  kvalitet: 'Lönsamhet och skuld',
  momentum: 'Kursutveckling ett år',
  stabilitet: 'Små svängningar',
};

const nr = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const DAG = /^\d{4}-\d\d-\d\d$/;
const dagUr = (ms: number) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' });

/** Bara de tal som finns. `faktor` räknar om andelar till procent. */
function plocka(rad: Record<string, unknown>, karta: Record<string, [string, number?]>): Record<string, number> {
  const ut: Record<string, number> = {};
  for (const [till, [fran, faktor = 1]] of Object.entries(karta)) {
    const v = nr(rad[fran]);
    if (v !== null) ut[till] = Math.round(v * faktor * 10_000) / 10_000;
  }
  return ut;
}

/** En sida ur fondlistan. `totalt` säger hur många sidor det finns. */
export function tolkaFonder(svar: unknown): { totalt: number; fonder: Ra[] } {
  const s = svar as { fundListViews?: unknown; totalNoFunds?: unknown };
  if (!Array.isArray(s?.fundListViews) || typeof s.totalNoFunds !== 'number') {
    throw new Error('Okänt format på fondlistan.');
  }
  const fonder = s.fundListViews.flatMap((f: Record<string, unknown>): Ra[] => {
    const kurs = nr(f?.nav);
    const kursdag = String(f?.navDate ?? '').slice(0, 10);
    const id = String(f?.orderbookId ?? '');
    if (!/^\d+$/.test(id) || typeof f.name !== 'string' || !kurs || !DAG.test(kursdag)) return [];
    // En fond som inte går att köpa är inget att välja mellan.
    if (f.buyable === false) return [];
    const typ = (Array.isArray(f.tagList) ? f.tagList : []).find((t) => t?.fundTagCategory === 'TYPE')?.title;
    return [
      {
        id,
        slag: 'fond',
        namn: f.name,
        isin: typeof f.isin === 'string' ? f.isin : null,
        grupp: String(f.category || typ || 'Övrigt'),
        land: null,
        valuta: String(f.currencyCode ?? f.currency ?? 'SEK'),
        kurs,
        kursdag,
        rapport: null,
        tal: {
          ...plocka(f, {
            avgift: ['totalFee'],
            sharpe: ['sharpeRatio'],
            svangning: ['standardDeviation'],
            m1: ['developmentOneMonth'],
            m3: ['developmentThreeMonths'],
            iar: ['developmentThisYear'],
            ar1: ['developmentOneYear'],
            ar3: ['developmentThreeYears'],
            ar5: ['developmentFiveYears'],
            ar10: ['developmentTenYears'],
            formogenhet: ['capital', 1e-6],
            agare: ['nrOfOwners'],
            risk: ['risk'],
            stjarnor: ['rating'],
          }),
          index: f.indexFund === true ? 1 : 0,
          valutaavgift: f.hasCurrencyExchangeFee === true ? 1 : 0,
        },
      },
    ];
  });
  return { totalt: s.totalNoFunds, fonder };
}

/** Aktierna i en sektor. */
export function tolkaAktier(svar: unknown, sektor: string): (Ra & { bolag: string })[] {
  const alla = (svar as { stocks?: unknown })?.stocks;
  if (!Array.isArray(alla)) throw new Error('Okänt format på aktielistan.');
  return alla.flatMap((a: Record<string, unknown>) => {
    const kurs = nr(a?.lastPrice);
    const tid = nr(a?.lastPriceUpdated);
    const id = String(a?.orderbookId ?? '');
    if (!/^\d+$/.test(id) || typeof a.name !== 'string' || !kurs || !tid) return [];
    const rorelse = nr(a.operatingCashFlow);
    const tillgangar = nr(a.totalAssets);
    return [
      {
        id,
        bolag: String(a.companyId ?? id),
        slag: 'aktie' as const,
        namn: a.name,
        isin: null,
        grupp: sektor,
        land: typeof a.countryCode === 'string' ? a.countryCode : null,
        valuta: String(a.currency),
        kurs,
        kursdag: dagUr(tid),
        rapport: DAG.test(String(a.nextCompanyReport)) ? String(a.nextCompanyReport) : null,
        tal: {
          ...plocka(a, {
            pe: ['priceEarningsRatio'],
            evebit: ['evEbitRatio'],
            pb: ['priceBookRatio'],
            roe: ['returnOnEquity', 100],
            roce: ['returnOnCapitalEmployed', 100],
            marginal: ['profitMargin', 100],
            skuld: ['netDebtEbitdaRatio'],
            utdelning: ['directYield', 100],
            m1: ['oneMonthChangePercent', 100],
            m3: ['threeMonthsChangePercent', 100],
            iar: ['startOfYearChangePercent', 100],
            ar1: ['oneYearChangePercent', 100],
            ar3: ['threeYearsChangePercent', 100],
            ar5: ['fiveYearsChangePercent', 100],
            svangning: ['volatility', 100],
            beta: ['beta'],
            borsvarde: ['marketCapitalization'],
            blankning: ['shortSellingRatio', 100],
            agare: ['numberOfOwners'],
          }),
          ...(rorelse !== null && tillgangar ? { kassaflode: Math.round((rorelse / tillgangar) * 10_000) / 100 } : {}),
        },
      },
    ];
  });
}

/**
 * Ett bolag en gång. A- och B-aktier och samma bolag på flera börser är samma
 * affär: noteringen i kronor går före, den slipper växlingsavgift, och sedan
 * den som flest äger.
 */
export function ettPerBolag<T extends Ra & { bolag: string }>(aktier: T[]): Ra[] {
  const basta = new Map<string, T>();
  const rang = (a: T) => (a.valuta === 'SEK' ? 1e12 : 0) + (a.tal.agare ?? 0);
  for (const a of aktier) {
    const b = basta.get(a.bolag);
    if (!b || rang(a) > rang(b)) basta.set(a.bolag, a);
  }
  return [...basta.values()].map(({ bolag: _, ...a }) => a);
}

/* Poäng ---------------------------------------------------------------- */

/** Minsta storlek för en poäng, i miljoner kronor. Mindre papper går inte att lita på siffrorna för. */
const MINST_BORSVARDE = 2_000;
const MINST_FORMOGENHET = 100;
/** Så många likar krävs för att en plats bland dem ska betyda något. */
export const MINST_LIKAR = 10;

/** Andelen som pappret slår, 0–100. Lika delar på platsen. */
function platser(varden: (number | null)[]): (number | null)[] {
  const kanda = varden.filter((v): v is number => v !== null).sort((a, b) => a - b);
  if (kanda.length < MINST_LIKAR) return varden.map(() => null);
  const under = (v: number, lika: boolean) => {
    let lo = 0;
    let hi = kanda.length;
    while (lo < hi) {
      const mitt = (lo + hi) >> 1;
      if (kanda[mitt] < v || (lika && kanda[mitt] === v)) lo = mitt + 1;
      else hi = mitt;
    }
    return lo;
  };
  return varden.map((v) =>
    v === null ? null : (((under(v, false) + under(v, true) - 1) / 2 / (kanda.length - 1)) * 100),
  );
}

/** Snittet av de platser som är kända. */
const snitt = (v: (number | null)[]): number | null => {
  const k = v.filter((x): x is number => x !== null);
  return k.length === 0 ? null : k.reduce((a, b) => a + b, 0) / k.length;
};

/** Högre är bättre i alla mått. Förlust ger sämsta värdering, inte ett billigt P/E. */
const omvant = (v: number | undefined): number | null => (v === undefined || v === 0 ? null : v < 0 ? -1 : 1 / v);

const MATT: Record<Slag, (p: Ra) => Record<string, (number | null)[]>> = {
  fond: ({ tal: t }) => ({
    avgift: [t.avgift === undefined ? null : -t.avgift],
    riskjusterat: [t.sharpe ?? null],
    langsikt: [t.ar3 ?? null, t.ar5 ?? null],
  }),
  aktie: ({ tal: t, grupp }) => ({
    // Banker och investmentbolag har varken rörelseresultat eller skuld i vanlig mening.
    vardering: grupp === 'Finans' ? [omvant(t.pe), omvant(t.pb)] : [omvant(t.pe), omvant(t.evebit)],
    kvalitet:
      grupp === 'Finans'
        ? [t.roe ?? null]
        : [
            t.roce ?? null,
            t.kassaflode ?? null,
            // Negativ skuldkvot är nettokassa, utom när det är resultatet som är negativt.
            t.skuld === undefined ? null : t.skuld < 0 && (t.evebit ?? 0) < 0 ? -1e6 : -t.skuld,
          ],
    // Senaste månaden räknas bort: den vänder oftare än den fortsätter.
    momentum: [t.ar1 === undefined || t.m1 === undefined ? null : (1 + t.ar1 / 100) / (1 + t.m1 / 100) - 1],
    stabilitet: [t.svangning ? -t.svangning : null],
  }),
};

const storNog = (p: Ra) =>
  p.slag === 'aktie'
    ? (p.tal.borsvarde ?? 0) >= MINST_BORSVARDE
    : (p.tal.formogenhet ?? 0) >= MINST_FORMOGENHET && p.tal.ar3 !== undefined;

/** Sätter poäng på alla. De som inte går att bedöma får `null`. */
export function satPoang(alla: Ra[]): Papper[] {
  const grupper = new Map<string, Ra[]>();
  for (const p of alla) if (storNog(p)) grupper.set(p.grupp, [...(grupper.get(p.grupp) ?? []), p]);

  const klara = new Map<string, Pick<Papper, 'poang' | 'delar'>>();
  for (const grupp of grupper.values()) {
    const matt = grupp.map((p) => MATT[p.slag](p));
    const vikter = VIKTER[grupp[0].slag];
    const delar = Object.keys(vikter).map((d) => {
      const kolumner = matt[0][d].map((_, k) => platser(matt.map((m) => m[d][k])));
      return [d, grupp.map((_, i) => snitt(kolumner.map((kol) => kol[i])))] as const;
    });
    grupp.forEach((p, i) => {
      const egna = delar.map(([d, v]) => [d, v[i]] as const);
      if (egna.some(([, v]) => v === null)) return;
      klara.set(p.id, {
        poang: Math.round(egna.reduce((a, [d, v]) => a + (v! * vikter[d]) / 100, 0)),
        delar: Object.fromEntries(egna.map(([d, v]) => [d, Math.round(v!)])),
      });
    });
  }
  return alla.map((p) => ({ ...p, ...(klara.get(p.id) ?? { poang: null, delar: {} }) }));
}

/* Kortlista ------------------------------------------------------------ */

/**
 * De bästa ur varje grupp, så att modellen får välja mellan marknader och inte
 * bara får tjugo fonder av samma sort. Papper utan poäng är aldrig med.
 */
export function kortlista(alla: Papper[], perGrupp: number, hogst: number): Papper[] {
  const bast = alla.filter((p) => p.poang !== null).sort((a, b) => b.poang! - a.poang! || a.id.localeCompare(b.id));
  const antal = new Map<string, number>();
  const varv: { p: Papper; n: number }[] = [];
  for (const p of bast) {
    const n = antal.get(p.grupp) ?? 0;
    if (n >= perGrupp) continue;
    antal.set(p.grupp, n + 1);
    varv.push({ p, n });
  }
  // Varje grupps etta före någon grupps tvåa.
  return varv.sort((a, b) => a.n - b.n || b.p.poang! - a.p.poang!).slice(0, hogst).map((v) => v.p);
}
