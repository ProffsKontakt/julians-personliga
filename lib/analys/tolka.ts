/**
 * Allt appen vet om ett enda papper, tolkat ur Avanzas öppna sidor. Ren kod utan
 * nätverk; hämtningen ligger i hamta.ts. Tolkarna kastar när grunden inte känns
 * igen. En del som saknas blir null eller tom, aldrig noll.
 */

export type Papperstyp = 'aktie' | 'etf' | 'fond';
export type Period = '1m' | '1a' | '3a' | '5a' | 'allt';

export const TYPER: Papperstyp[] = ['aktie', 'etf', 'fond'];
export const PERIODER: Period[] = ['1m', '1a', '3a', '5a', 'allt'];

export interface Andel {
  namn: string;
  /** Procent. */
  andel: number;
  /** Sidan för det bolaget, när källan säger vilket det är. */
  id?: string;
}

export interface Rapport {
  period: string;
  text: string;
  punkter: string[];
}

export interface Insyn {
  /** Köp och försäljningar på börsen sedan `fran`, i `valuta`. */
  fran: string;
  kop: number;
  salj: number;
  valuta: string;
  affarer: { datum: string; vem: string; roll: string; typ: 'kop' | 'salj'; varde: number }[];
}

export interface Analys {
  id: string;
  typ: Papperstyp;
  namn: string;
  isin: string | null;
  valuta: string;
  /** Börsen eller fondbolaget. */
  plats: string | null;
  beskrivning: string | null;
  kurs: { senast: number; andring: number | null; dag: string };
  /** Samma nycklar som i lib/marknad/papper.ts, så att de går att jämföra med gruppen. */
  tal: Record<string, number>;
  /** Korta uppgifter i klartext: vd, start, jämförelseindex. */
  fakta: [string, string][];
  handelser: { datum: string; vad: string }[];
  utdelningar: { datum: string; belopp: number; valuta: string }[];
  rapporter: Rapport[];
  insyn: Insyn | null;
  nyheter: { datum: string; rubrik: string; kalla: string; url: string | null }[];
  agare: { namn: string; kapital: number; roster: number }[];
  innehav: Andel[];
  sektorer: Andel[];
  lander: Andel[];
  /** Dagen innehaven gäller. */
  innehavPer: string | null;
  /** Källor som inte svarade den här gången. */
  saknas: string[];
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v !== null && typeof v === 'object' ? (v as Obj) : {});
const lista = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const nr = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim() : null);
const DAG = /^\d{4}-\d\d-\d\d$/;
const dag = (v: unknown): string | null => {
  const d = String(v ?? '').slice(0, 10);
  return DAG.test(d) ? d : null;
};
const dagUr = (ms: number) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' });
const utanTaggar = (s: string) => s.replace(/<sup>.*?<\/sup>|<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

/** Bara de tal som finns. `faktor` räknar om andelar till procent. */
function plocka(rad: Obj, karta: Record<string, [string, number?]>): Record<string, number> {
  const ut: Record<string, number> = {};
  for (const [till, [fran, faktor = 1]] of Object.entries(karta)) {
    const v = nr(rad[fran]);
    if (v !== null) ut[till] = Math.round(v * faktor * 10_000) / 10_000;
  }
  return ut;
}

const HANDELSE: Record<string, string> = {
  INTERIM_REPORT: 'Kvartalsrapport',
  ANNUAL_REPORT: 'Bokslut',
  GENERAL_MEETING: 'Årsstämma',
  EXTRAORDINARY_GENERAL_MEETING: 'Extra stämma',
};
const SEKTOR: Record<string, string> = {
  PUBLIC: 'Allmännyttigt',
  INDUSTRY: 'Industri',
  FINANCE: 'Finans',
  COMMODITIES: 'Råvaror',
  HEALTH_CARE: 'Hälsovård',
  ENERGY: 'Energi',
  REAL_ESTATE: 'Fastigheter',
  CONSUMER_CYCLIC: 'Konsument, cyklisk',
  CONSUMER_STABLE: 'Konsument, stabil',
  COMMUNICATIONS: 'Kommunikation',
  TECH: 'Teknik',
};

const TOMT = {
  handelser: [], utdelningar: [], rapporter: [], insyn: null, nyheter: [], agare: [],
  innehav: [], sektorer: [], lander: [], innehavPer: null, saknas: [],
};

function kurs(svar: unknown): Analys['kurs'] {
  const s = obj(svar);
  const senast = nr(s.last);
  const tid = nr(s.timeOfLast);
  if (!senast || !tid) throw new Error('Pappret har ingen kurs hos källan.');
  return { senast, andring: nr(s.changePercent), dag: dagUr(tid) };
}

const utdelningar = (v: unknown): Analys['utdelningar'] =>
  lista(v).flatMap((u) => {
    const datum = dag(u.exDate);
    const belopp = nr(u.amount);
    return datum && belopp ? [{ datum, belopp, valuta: text(u.currencyCode) ?? '' }] : [];
  });

const kandRoll = (v: unknown) => {
  const r = text(v) ?? '';
  return /^okänd$/i.test(r) ? '' : r;
};

/** Bara affärer på börsen. Tilldelningar i program och gåvor säger ingenting om vad de tror. */
export function tolkaInsyn(svar: unknown, fran: string): Insyn | null {
  const alla = obj(svar).transactions;
  if (!Array.isArray(alla)) return null;
  const affarer = lista(alla).flatMap((a) => {
    const datum = dag(a.transactionDate);
    const varde = nr(a.totalValue);
    const typ = /^köp/i.test(String(a.transactionType)) ? 'kop' : /^(sälj|avyttring|försäljning)/i.test(String(a.transactionType)) ? 'salj' : null;
    if (!datum || datum < fran || !varde || !typ || !a.marketTransaction || a.equityProgram) return [];
    return [{ datum, vem: text(a.insiderName) ?? 'Okänd', roll: kandRoll(a.insiderPosition), typ, varde: Math.abs(varde), valuta: text(a.currency) ?? '' } as const];
  });
  // Belopp i olika valutor går inte att lägga ihop.
  const valuta = affarer[0]?.valuta ?? '';
  const samma = affarer.filter((a) => a.valuta === valuta);
  const summa = (typ: 'kop' | 'salj') => samma.filter((a) => a.typ === typ).reduce((s, a) => s + a.varde, 0);
  return {
    fran,
    kop: summa('kop'),
    salj: summa('salj'),
    valuta,
    affarer: samma.map(({ valuta: _, ...a }) => a).sort((a, b) => b.datum.localeCompare(a.datum)),
  };
}

export function tolkaNyheter(svar: unknown): Analys['nyheter'] {
  return lista(svar)
    .flatMap((n) => {
      const datum = dag(n.timePublished);
      const rubrik = text(n.headline);
      // Börsens dagliga sammandrag nämner bolaget men handlar inte om det.
      if (!datum || !rubrik || /OMXS|VINX|\(OMS\)|INDEXEN/.test(rubrik)) return [];
      const url = text(n.fullArticleLink);
      return [{ datum, rubrik, kalla: text(n.newsSource) ?? '', url: url && /^https:\/\//.test(url) ? url : null }];
    })
    .slice(0, 20);
}

const rapporter = (v: unknown): Rapport[] =>
  lista(v).flatMap((r) => {
    const s = obj(r.companyReportSummary);
    const p = obj(s.reportPeriodAndYear);
    const t = text(s.summary);
    if (!t) return [];
    const punkter = (Array.isArray(s.highlights) ? s.highlights : []).filter((x) => typeof x === 'string').map(utanTaggar);
    return [{ period: `${p.reportPeriod ?? ''} ${p.financialYear ?? ''}`.trim(), text: utanTaggar(t), punkter }];
  });

/** Aktien. `detaljer`, `insyn` och `nyheter` får vara null när källan inte svarat. */
export function tolkaAktie(
  svar: { grund: unknown; kurs: unknown; detaljer: unknown; insyn: unknown; nyheter: unknown },
  datum: { idag: string; fran: string },
): Analys {
  const g = obj(svar.grund);
  const notering = obj(g.listing);
  const namn = text(g.name);
  const valuta = text(notering.currency);
  if (!namn || !valuta) throw new Error('Okänt format på aktien från Avanza.');
  const d = obj(svar.detaljer);
  const bolag = obj(d.company);
  const k = obj(d.keyIndicators);
  const varde = obj(k.marketCapital);
  const insyn = tolkaInsyn(svar.insyn, datum.fran);
  const sektorer = lista(d.sectors).flatMap((s) => text(s.sectorName) ?? []);
  const vd = text(bolag.ceo);
  const ordforande = text(bolag.chairman);
  return {
    ...TOMT,
    id: String(g.orderbookId),
    typ: 'aktie',
    namn,
    isin: text(g.isin),
    valuta,
    plats: text(notering.marketPlaceName),
    beskrivning: text(bolag.description),
    kurs: kurs(svar.kurs),
    tal: {
      ...plocka(k, {
        pe: ['priceEarningsRatio'],
        evebit: ['evEbitRatio'],
        pb: ['priceBookRatio'],
        ps: ['priceSalesRatio'],
        roe: ['returnOnEquity', 100],
        roce: ['returnOnCapitalEmployed', 100],
        bruttomarginal: ['grossMargin', 100],
        rorelsemarginal: ['operatingProfitMargin', 100],
        marginal: ['netMargin', 100],
        soliditet: ['equityRatio', 100],
        skuld: ['netDebtEbitdaRatio'],
        utdelning: ['totalDirectYield', 100],
        svangning: ['volatility', 100],
        beta: ['beta'],
        blankning: ['shortSellingRatio', 100],
        agare: ['numberOfOwners'],
      }),
    },
    fakta: [
      ...(sektorer.length ? [['Bransch', sektorer.join(', ')] as [string, string]] : []),
      ...(nr(varde.value) ? [['Börsvärde', miljarder(varde.value as number, text(varde.currency) ?? valuta)] as [string, string]] : []),
      ...(vd ? [['Vd', vd] as [string, string]] : []),
      ...(ordforande ? [['Ordförande', ordforande] as [string, string]] : []),
    ],
    handelser: lista(d.companyEvents)
      .flatMap((e) => {
        const nar = dag(e.date);
        const vad = HANDELSE[String(e.type)];
        return nar && vad && nar >= datum.idag ? [{ datum: nar, vad: e.isConfirmed === false ? `${vad}, preliminärt` : vad }] : [];
      })
      .concat(utdelningar(obj(d.dividends).events).map((u) => ({ datum: u.datum, vad: `Handlas utan utdelningen på ${u.belopp.toLocaleString('sv-SE')} ${u.valuta}` })))
      .filter((h) => h.datum >= datum.idag)
      .sort((a, b) => a.datum.localeCompare(b.datum)),
    utdelningar: utdelningar(obj(d.dividends).pastEvents),
    rapporter: rapporter(d.companyReports),
    insyn,
    nyheter: tolkaNyheter(svar.nyheter),
    agare: lista(obj(d.companyOwners).owners).flatMap((a) => {
      const n = text(a.name);
      const kapital = nr(a.percentOfCapital);
      return n && kapital !== null ? [{ namn: n, kapital, roster: nr(a.percentOfVotes) ?? kapital }] : [];
    }),
    saknas: [
      ...(svar.detaljer === null ? ['nyckeltal och rapporter'] : []),
      ...(insyn === null ? ['insynsaffärer'] : []),
      ...(svar.nyheter === null ? ['nyheter'] : []),
    ],
  };
}

const miljarder = (v: number, valuta: string) =>
  `${(v / 1e9).toLocaleString('sv-SE', { maximumFractionDigits: v < 1e10 ? 1 : 0 })} miljarder ${valuta}`;

/** Utveckling i procent ur källans gamla slutkurser. Utan utdelningar. */
function utveckling(nu: number, da: Obj): Record<string, number> {
  const ut: Record<string, number> = {};
  for (const [till, fran] of [['m1', 'oneMonth'], ['m3', 'threeMonths'], ['iar', 'startOfYear'], ['ar1', 'oneYear'], ['ar3', 'threeYears'], ['ar5', 'fiveYears']]) {
    const v = nr(da[fran]);
    if (v) ut[till] = Math.round((nu / v - 1) * 10_000) / 100;
  }
  return ut;
}

export function tolkaEtf(svar: { grund: unknown; detaljer: unknown }): Analys {
  const g = obj(svar.grund);
  const notering = obj(g.listing);
  const namn = text(g.name);
  const valuta = text(notering.currency);
  if (!namn || !valuta) throw new Error('Okänt format på den börshandlade fonden från Avanza.');
  const d = obj(svar.detaljer);
  const k = obj(g.keyIndicators);
  const nu = kurs(g.quote);
  const avgift = nr(obj(d.fee).totalPercentageFee);
  const kategori = [text(d.assetCategory), text(d.category)].filter((x) => x !== null).join(', ');
  const havstang = nr(k.leverage);
  const riktning = text(k.direction);
  return {
    ...TOMT,
    id: String(g.orderbookId),
    typ: 'etf',
    namn,
    isin: text(g.isin),
    valuta,
    plats: text(notering.marketPlaceName),
    beskrivning: text(d.description),
    kurs: nu,
    tal: {
      ...(avgift === null ? {} : { avgift }),
      ...utveckling(nu.senast, obj(g.historicalClosingPrices)),
      ...plocka(k, { utdelning: ['historicYield', 100], agare: ['numberOfOwners'] }),
    },
    fakta: [
      ...(kategori ? [['Slag', kategori] as [string, string]] : []),
      ...(text(d.issuer) ? [['Utgivare', text(d.issuer)!] as [string, string]] : []),
      // Hävstång och nedåtriktning är det första man behöver veta om en sådan fond.
      ...(havstang !== null && havstang !== 1 ? [['Hävstång', `${havstang.toLocaleString('sv-SE')} gånger, räknat per dag`] as [string, string]] : []),
      ...(riktning && riktning !== 'Lång' ? [['Riktning', riktning] as [string, string]] : []),
      ...(dag(d.introDate) ? [['Start', dag(d.introDate)!] as [string, string]] : []),
    ],
    utdelningar: utdelningar(obj(d.dividends).pastEvents),
    innehav: storst(
      lista(d.fundExposures).flatMap((i) => {
        const n = text(i.name);
        const a = nr(i.exposure);
        return n && a ? [{ namn: n, andel: Math.round(a * 10_000) / 100, ...(i.instrumentType === 'STOCK' ? { id: String(i.orderbookId) } : {}) }] : [];
      }),
      25,
    ),
    sektorer: storst(vikter(obj(d.sectorExposures).exposures, 'sector', (s) => SEKTOR[s] ?? s)),
    lander: storst(vikter(obj(d.countryExposures).exposures, 'countryName')),
    innehavPer: dag(d.portfolioDate),
    saknas: svar.detaljer === null ? ['avgift och innehåll'] : [],
  };
}

const vikter = (v: unknown, nyckel: string, namnge = (s: string) => s): Andel[] =>
  lista(v).flatMap((r) => {
    const n = text(r[nyckel]);
    const a = nr(r.weight);
    return n && a ? [{ namn: namnge(n), andel: a }] : [];
  });
const storst = (a: Andel[], antal = 12): Andel[] => a.sort((x, y) => y.andel - x.andel).slice(0, antal);

export function tolkaFond(svar: unknown, id: string): Analys {
  const f = obj(svar);
  const namn = text(f.name);
  const senast = nr(f.nav);
  const kursdag = dag(f.navDate);
  const valuta = text(f.currency);
  if (!namn || !valuta) throw new Error('Okänt format på fonden från Avanza.');
  if (!senast || !kursdag) throw new Error('Pappret har ingen kurs hos källan.');
  const andelar = (v: unknown): Andel[] =>
    lista(v).flatMap((r) => {
      const n = text(r.name);
      const a = nr(r.y);
      const bolag = String(r.orderbookId ?? '');
      return n && a ? [{ namn: n, andel: a, ...(/^\d+$/.test(bolag) ? { id: bolag } : {}) }] : [];
    });
  const forvaltare = lista(f.fundManagers).flatMap((m) => {
    const n = text(m.name);
    return n ? [dag(m.startDate) ? `${n} sedan ${dag(m.startDate)!.slice(0, 4)}` : n] : [];
  });
  const kategorier = (Array.isArray(f.categories) ? f.categories : []).filter((c) => typeof c === 'string');
  const fakta: [string, string | null][] = [
    ['Slag', [f.indexFund === true ? 'Indexfond' : 'Aktivt förvaltad', text(f.fundTypeName), ...kategorier].filter(Boolean).join(', ')],
    ['Jämförelseindex', text(f.primaryBenchmark)],
    ['Förvaltare', forvaltare.join(', ') || null],
    ['Start', dag(f.startDate)],
    ['Bör ägas', text(f.recommendedHoldingPeriod)],
  ];
  return {
    ...TOMT,
    id,
    typ: 'fond',
    namn,
    isin: text(f.isin),
    valuta,
    plats: text(obj(f.adminCompany).name),
    beskrivning: text(f.description),
    kurs: { senast, andring: nr(f.developmentOneDay), dag: kursdag },
    tal: plocka(f, {
      avgift: ['productFee'],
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
    }),
    fakta: fakta.filter((r): r is [string, string] => !!r[1]),
    innehav: storst(andelar(f.holdingChartData)),
    sektorer: storst(andelar(f.sectorChartData)),
    lander: storst(andelar(f.countryChartData)),
    innehavPer: dag(f.portfolioDate),
  };
}

/* Kurvan ---------------------------------------------------------------- */

export interface Punkt {
  t: number;
  /** Utveckling i procent sedan periodens början. */
  v: number;
  /** Kursen den dagen. Fonder ger bara utvecklingen. */
  kurs?: number;
}

export function tolkaKurva(svar: unknown): Punkt[] {
  const s = obj(svar);
  if (Array.isArray(s.dataSerie)) {
    return lista(s.dataSerie).flatMap((p) => {
      const t = nr(p.x);
      const v = nr(p.y);
      return t !== null && v !== null ? [{ t, v }] : [];
    });
  }
  if (!Array.isArray(s.ohlc)) throw new Error('Okänt format på kurshistoriken.');
  const punkter = lista(s.ohlc).flatMap((p) => {
    const t = nr(p.timestamp);
    const k = nr(p.close);
    return t !== null && k ? [{ t, kurs: k }] : [];
  });
  return punkter.map((p) => ({ ...p, v: (p.kurs / punkter[0].kurs - 1) * 100 }));
}

const DYGN = 86_400_000;

/**
 * Jämförelsen vid varje punkt på pappret, räknad från samma dag. Finns den inte
 * från början av perioden blir det ingen jämförelse: en kurva som börjar senare
 * hade sett sämre eller bättre ut än den var.
 */
export function jamfor(papper: Punkt[], index: Punkt[]): number[] | null {
  if (papper.length < 2 || index.length < 2 || index[0].t > papper[0].t + 10 * DYGN) return null;
  let i = 0;
  const nu = papper.map(({ t }) => {
    while (i + 1 < index.length && index[i + 1].t <= t) i++;
    return index[i].v;
  });
  // Båda mäts från periodens början. Har indexet längre historia räknas det om.
  if (index[0].t > papper[0].t - 10 * DYGN) return nu;
  return nu.map((v) => ((1 + v / 100) / (1 + nu[0] / 100) - 1) * 100);
}
