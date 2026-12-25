/**
 * De tekniska verktygen. Ren kod: grafen, regeltestet och underlaget till Jarvis räknar
 * med samma funktioner, så att alla ser samma siffror.
 *
 * Ett värde vid stapel i räknas bara ur staplarna 0 till i. Den som bryter mot det bygger ett
 * test som ser framtiden, och `test/teknik.test.mjs` fäller det.
 */
export interface Ljus {
  /** Staplens början, i millisekunder. */
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  /** `null` när källan inte har någon volym. */
  v: number | null;
}
export type Serie = (number | null)[];

interface Falt {
  nyckel: string;
  namn: string;
  forval: number;
  minst: number;
  hogst: number;
  steg?: number;
}
interface Linje {
  nyckel: string;
  namn: string;
  stil?: 'staplar' | 'prickar' | 'streckad';
}
export interface Verktyg {
  id: string;
  namn: string;
  grupp: 'Trend' | 'Fart' | 'Svängning' | 'Volym';
  /** Vad det säger, för den som inte kan det sedan förut. */
  om: string;
  /** I samma ruta som kursen, eller i en egen under. */
  plats: 'kurs' | 'egen';
  /** Fonder har varken högsta och lägsta eller volym. */
  kraver?: 'spann' | 'volym';
  falt: Falt[];
  linjer: Linje[];
  nivaer?: number[];
  rakna: (l: Ljus[], p: Record<string, number>) => Record<string, Serie>;
}

/* Byggstenarna ----------------------------------------------------------- */

const tom = (n: number): Serie => new Array<number | null>(n).fill(null);

/** Snittet av de n senaste. Ett hål i serien ger ett hål i svaret. */
export function snitt(x: Serie, n: number): Serie {
  const ut = tom(x.length);
  let summa = 0;
  let antal = 0;
  x.forEach((v, i) => {
    if (v === null) {
      summa = antal = 0;
      return;
    }
    summa += v;
    antal++;
    if (antal > n) {
      summa -= x[i - n]!;
      antal = n;
    }
    if (antal === n) ut[i] = summa / n;
  });
  return ut;
}

/** Glidande snitt som väger det senaste tyngst. Börjar som ett vanligt snitt av de n första. */
function utjamnat(x: Serie, n: number, vikt: number): Serie {
  const ut = tom(x.length);
  let summa = 0;
  let antal = 0;
  let nu: number | null = null;
  x.forEach((v, i) => {
    if (v === null) return;
    if (nu !== null) nu += (v - nu) * vikt;
    else {
      summa += v;
      if (++antal === n) nu = summa / n;
    }
    ut[i] = nu;
  });
  return ut;
}
export const ema = (x: Serie, n: number) => utjamnat(x, n, 2 / (n + 1));
/** Wilders utjämning, som RSI, ATR och ADX är definierade med. */
const wilder = (x: Serie, n: number) => utjamnat(x, n, 1 / n);

function wma(x: Serie, n: number): Serie {
  return x.map((_, i) => {
    let summa = 0;
    for (let k = 0; k < n; k++) {
      const v = i - k < 0 ? null : x[i - k];
      if (v === null) return null;
      summa += v * (n - k);
    }
    return (summa / (n * (n + 1))) * 2;
  });
}

/** Ett tal ur de n senaste värdena, när alla finns. */
const over = (x: Serie, n: number, f: (del: number[]) => number): Serie =>
  x.map((_, i) => {
    if (i < n - 1) return null;
    const del = x.slice(i - n + 1, i + 1);
    return del.includes(null) ? null : f(del as number[]);
  });
const hogst = (x: Serie, n: number) => over(x, n, (d) => Math.max(...d));
const lagst = (x: Serie, n: number) => over(x, n, (d) => Math.min(...d));
const spridning = (x: Serie, n: number) =>
  over(x, n, (d) => {
    const m = d.reduce((a, b) => a + b) / n;
    return Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / n);
  });

/** Räknar punkt för punkt på flera serier. Saknas en blir svaret ett hål. */
const ihop = (f: (...v: number[]) => number | null, ...s: Serie[]): Serie =>
  s[0].map((_, i) => {
    const v = s.map((x) => x[i]);
    if (v.includes(null)) return null;
    const ut = f(...(v as number[]));
    return ut === null || !Number.isFinite(ut) ? null : ut;
  });

const del = (l: Ljus[], k: 'o' | 'h' | 'l' | 'c' | 'v'): Serie => l.map((x) => x[k]);
const typiskt = (l: Ljus[]): Serie => l.map((x) => (x.h + x.l + x.c) / 3);
/** Hur långt kursen rört sig, med hoppet från gårdagens stängning inräknat. */
const rorelse = (l: Ljus[]): Serie =>
  l.map((x, i) => (i === 0 ? x.h - x.l : Math.max(x.h, l[i - 1].c) - Math.min(x.l, l[i - 1].c)));
const atr = (l: Ljus[], n: number) => wilder(rorelse(l), n);
const andring = (x: Serie, n = 1): Serie => x.map((v, i) => (i < n || v === null || x[i - n] === null ? null : v - x[i - n]!));
const summan = (x: Serie, n: number) => over(x, n, (d) => d.reduce((a, b) => a + b));

/* Listan ----------------------------------------------------------------- */

const LANGD = (forval: number, namn = 'Längd'): Falt => ({ nyckel: 'n', namn, forval, minst: 2, hogst: 400 });
const enkel = (id: string, namn: string, om: string, forval: number, f: (x: Serie, n: number) => Serie): Verktyg => ({
  id,
  namn,
  om,
  grupp: 'Trend',
  plats: 'kurs',
  falt: [LANGD(forval)],
  linjer: [{ nyckel: 'v', namn }],
  rakna: (l, p) => ({ v: f(del(l, 'c'), p.n) }),
});

export const VERKTYG: Verktyg[] = [
  enkel('sma', 'Glidande snitt', 'Snittet av de senaste stängningarna. Kursen över snittet betyder att trenden pekar upp.', 50, snitt),
  enkel('ema', 'Exponentiellt snitt', 'Som ett glidande snitt, men det senaste väger tyngst. Svänger snabbare och oftare fel.', 20, ema),
  enkel('wma', 'Viktat snitt', 'Snitt där varje dag väger lite mer än dagen före.', 30, wma),
  enkel('hma', 'Hulls snitt', 'Ett snitt som ligger tätt intill kursen utan att bli hackigt.', 30, (x, n) => {
    const rot = Math.max(2, Math.round(Math.sqrt(n)));
    return wma(ihop((a, b) => 2 * a - b, wma(x, Math.max(2, Math.floor(n / 2))), wma(x, n)), rot);
  }),
  {
    id: 'vwap',
    namn: 'Volymvägt snitt',
    grupp: 'Trend',
    om: 'Snittpriset som faktiskt betalats, vägt med volymen. Under det är de flesta köpare på minus.',
    plats: 'kurs',
    kraver: 'volym',
    falt: [LANGD(20)],
    linjer: [{ nyckel: 'v', namn: 'Volymvägt snitt' }],
    rakna: (l, p) => {
      const v = del(l, 'v');
      return { v: ihop((a, b) => a / b, summan(ihop((x, y) => x * y, typiskt(l), v), p.n), summan(v, p.n)) };
    },
  },
  {
    id: 'bollinger',
    namn: 'Bollingerband',
    grupp: 'Svängning',
    om: 'Ett band kring snittet som vidgas när kursen svänger. Trånga band kommer ofta före en stor rörelse, åt vilket håll säger de inte.',
    plats: 'kurs',
    falt: [LANGD(20), { nyckel: 'k', namn: 'Bredd', forval: 2, minst: 0.5, hogst: 5, steg: 0.5 }],
    linjer: [{ nyckel: 'topp', namn: 'Övre' }, { nyckel: 'mitt', namn: 'Mitten', stil: 'streckad' }, { nyckel: 'botten', namn: 'Undre' }],
    rakna: (l, p) => {
      const c = del(l, 'c');
      const mitt = snitt(c, p.n);
      const s = spridning(c, p.n);
      return { topp: ihop((m, d) => m + p.k * d, mitt, s), mitt, botten: ihop((m, d) => m - p.k * d, mitt, s) };
    },
  },
  {
    id: 'keltner',
    namn: 'Keltnerkanal',
    grupp: 'Svängning',
    om: 'Som Bollinger, men bredden kommer ur dagens spann. Ryckigheten i en enda dag slår inte igenom lika hårt.',
    plats: 'kurs',
    kraver: 'spann',
    falt: [LANGD(20), { nyckel: 'k', namn: 'Bredd', forval: 2, minst: 0.5, hogst: 5, steg: 0.5 }],
    linjer: [{ nyckel: 'topp', namn: 'Övre' }, { nyckel: 'mitt', namn: 'Mitten', stil: 'streckad' }, { nyckel: 'botten', namn: 'Undre' }],
    rakna: (l, p) => {
      const mitt = ema(del(l, 'c'), p.n);
      const a = atr(l, p.n);
      return { topp: ihop((m, d) => m + p.k * d, mitt, a), mitt, botten: ihop((m, d) => m - p.k * d, mitt, a) };
    },
  },
  {
    id: 'donchian',
    namn: 'Donchiankanal',
    grupp: 'Trend',
    om: 'Högsta och lägsta kursen under perioden. Ett nytt högsta är det klassiska köpläget i en trendregel.',
    plats: 'kurs',
    falt: [LANGD(20)],
    linjer: [{ nyckel: 'topp', namn: 'Högsta' }, { nyckel: 'botten', namn: 'Lägsta' }],
    rakna: (l, p) => ({ topp: hogst(del(l, 'h'), p.n), botten: lagst(del(l, 'l'), p.n) }),
  },
  {
    id: 'supertrend',
    namn: 'Supertrend',
    grupp: 'Trend',
    om: 'En linje som följer efter kursen och byter sida när trenden bryts. Används ofta som rörlig stopp.',
    plats: 'kurs',
    kraver: 'spann',
    falt: [LANGD(10), { nyckel: 'k', namn: 'Avstånd', forval: 3, minst: 1, hogst: 10, steg: 0.5 }],
    linjer: [{ nyckel: 'v', namn: 'Supertrend' }],
    rakna: (l, p) => {
      const a = atr(l, p.n);
      const v = tom(l.length);
      let topp = Infinity;
      let botten = -Infinity;
      let upp = true;
      l.forEach((x, i) => {
        if (a[i] === null) return;
        const mitt = (x.h + x.l) / 2;
        const fore = i > 0 ? l[i - 1].c : x.c;
        // Linjen får bara dras åt trendens håll, tills kursen gått igenom den.
        topp = Math.min(mitt + p.k * a[i]!, fore <= topp ? topp : Infinity);
        botten = Math.max(mitt - p.k * a[i]!, fore >= botten ? botten : -Infinity);
        if (upp ? x.c < botten : x.c > topp) upp = !upp;
        v[i] = upp ? botten : topp;
      });
      return { v };
    },
  },
  {
    id: 'psar',
    namn: 'Parabolisk stopp',
    grupp: 'Trend',
    om: 'Prickar som kryper närmare kursen ju längre trenden pågår. När kursen når dem är trenden slut enligt verktyget.',
    plats: 'kurs',
    kraver: 'spann',
    falt: [
      { nyckel: 'steg', namn: 'Steg', forval: 0.02, minst: 0.01, hogst: 0.1, steg: 0.01 },
      { nyckel: 'tak', namn: 'Tak', forval: 0.2, minst: 0.1, hogst: 0.5, steg: 0.05 },
    ],
    linjer: [{ nyckel: 'v', namn: 'Stopp', stil: 'prickar' }],
    rakna: (l, p) => {
      const v = tom(l.length);
      if (l.length < 2) return { v };
      let upp = l[1].c >= l[0].c;
      let stopp = upp ? l[0].l : l[0].h;
      let ytter = upp ? l[1].h : l[1].l;
      let fart = p.steg;
      v[1] = stopp;
      for (let i = 2; i < l.length; i++) {
        stopp += fart * (ytter - stopp);
        // Stoppen får aldrig ligga inne i de två senaste staplarna.
        stopp = upp ? Math.min(stopp, l[i - 1].l, l[i - 2].l) : Math.max(stopp, l[i - 1].h, l[i - 2].h);
        if (upp ? l[i].l < stopp : l[i].h > stopp) {
          upp = !upp;
          stopp = ytter;
          ytter = upp ? l[i].h : l[i].l;
          fart = p.steg;
        } else if (upp ? l[i].h > ytter : l[i].l < ytter) {
          ytter = upp ? l[i].h : l[i].l;
          fart = Math.min(p.tak, fart + p.steg);
        }
        v[i] = stopp;
      }
      return { v };
    },
  },
  {
    id: 'ichimoku',
    namn: 'Ichimoku',
    grupp: 'Trend',
    om: 'Fyra linjer som visar trend och stöd på en gång. Kursen över båda molnkanterna räknas som en stark trend.',
    plats: 'kurs',
    kraver: 'spann',
    falt: [
      { nyckel: 'kort', namn: 'Kort', forval: 9, minst: 2, hogst: 100 },
      { nyckel: 'mellan', namn: 'Mellan', forval: 26, minst: 5, hogst: 200 },
      { nyckel: 'lang', namn: 'Lång', forval: 52, minst: 10, hogst: 400 },
    ],
    linjer: [
      { nyckel: 'tenkan', namn: 'Kort linje' },
      { nyckel: 'kijun', namn: 'Mellanlinje' },
      { nyckel: 'a', namn: 'Molnkant A', stil: 'streckad' },
      { nyckel: 'b', namn: 'Molnkant B', stil: 'streckad' },
    ],
    rakna: (l, p) => {
      const mitt = (n: number) => ihop((h, b) => (h + b) / 2, hogst(del(l, 'h'), n), lagst(del(l, 'l'), n));
      const fram = (x: Serie): Serie => x.map((_, i) => (i < p.mellan ? null : x[i - p.mellan]));
      const tenkan = mitt(p.kort);
      const kijun = mitt(p.mellan);
      return { tenkan, kijun, a: fram(ihop((x, y) => (x + y) / 2, tenkan, kijun)), b: fram(mitt(p.lang)) };
    },
  },
  {
    id: 'rsi',
    namn: 'RSI',
    grupp: 'Fart',
    om: 'Hur stor del av rörelsen som varit uppåt, 0 till 100. Över 70 kallas överköpt, men i en stark trend kan den ligga där i månader.',
    plats: 'egen',
    falt: [LANGD(14)],
    linjer: [{ nyckel: 'v', namn: 'RSI' }],
    nivaer: [30, 70],
    rakna: (l, p) => {
      const d = andring(del(l, 'c'));
      const upp = wilder(d.map((x) => x && Math.max(x, 0)), p.n);
      const ner = wilder(d.map((x) => x && Math.max(-x, 0)), p.n);
      return { v: ihop((u, n) => (u + n === 0 ? 50 : (100 * u) / (u + n)), upp, ner) };
    },
  },
  {
    id: 'macd',
    namn: 'MACD',
    grupp: 'Fart',
    om: 'Avståndet mellan ett snabbt och ett långsamt snitt. Staplarna visar om farten ökar eller avtar.',
    plats: 'egen',
    falt: [
      { nyckel: 'snabb', namn: 'Snabb', forval: 12, minst: 2, hogst: 100 },
      { nyckel: 'trog', namn: 'Långsam', forval: 26, minst: 3, hogst: 200 },
      { nyckel: 'signal', namn: 'Signal', forval: 9, minst: 2, hogst: 50 },
    ],
    linjer: [{ nyckel: 'stapel', namn: 'Skillnad', stil: 'staplar' }, { nyckel: 'v', namn: 'MACD' }, { nyckel: 'signal', namn: 'Signal', stil: 'streckad' }],
    nivaer: [0],
    rakna: (l, p) => {
      const c = del(l, 'c');
      const v = ihop((a, b) => a - b, ema(c, p.snabb), ema(c, p.trog));
      const signal = ema(v, p.signal);
      return { stapel: ihop((a, b) => a - b, v, signal), v, signal };
    },
  },
  {
    id: 'stokastisk',
    namn: 'Stokastisk',
    grupp: 'Fart',
    om: 'Var kursen stängde i periodens spann. 100 är på det högsta, 0 på det lägsta.',
    plats: 'egen',
    kraver: 'spann',
    falt: [LANGD(14), { nyckel: 'd', namn: 'Utjämning', forval: 3, minst: 1, hogst: 20 }],
    linjer: [{ nyckel: 'k', namn: 'Snabb' }, { nyckel: 'd', namn: 'Utjämnad', stil: 'streckad' }],
    nivaer: [20, 80],
    rakna: (l, p) => {
      const k = ihop((c, h, b) => (h === b ? 50 : (100 * (c - b)) / (h - b)), del(l, 'c'), hogst(del(l, 'h'), p.n), lagst(del(l, 'l'), p.n));
      return { k, d: snitt(k, p.d) };
    },
  },
  {
    id: 'cci',
    namn: 'CCI',
    grupp: 'Fart',
    om: 'Hur ovanligt långt från sitt snitt kursen är. Över 100 eller under −100 är mer än vanligt brus.',
    plats: 'egen',
    kraver: 'spann',
    falt: [LANGD(20)],
    linjer: [{ nyckel: 'v', namn: 'CCI' }],
    nivaer: [-100, 100],
    rakna: (l, p) => {
      const x = typiskt(l);
      const m = snitt(x, p.n);
      const avvikelse = over(x, p.n, (d) => {
        const mitt = d.reduce((a, b) => a + b) / d.length;
        return d.reduce((a, b) => a + Math.abs(b - mitt), 0) / d.length;
      });
      return { v: ihop((a, b, c) => (c === 0 ? 0 : (a - b) / (0.015 * c)), x, m, avvikelse) };
    },
  },
  {
    id: 'williams',
    namn: 'Williams %R',
    grupp: 'Fart',
    om: 'Samma idé som stokastisk, men räknad från toppen: 0 är på det högsta, −100 på det lägsta.',
    plats: 'egen',
    kraver: 'spann',
    falt: [LANGD(14)],
    linjer: [{ nyckel: 'v', namn: 'Williams %R' }],
    nivaer: [-80, -20],
    rakna: (l, p) => ({
      v: ihop((c, h, b) => (h === b ? -50 : (-100 * (h - c)) / (h - b)), del(l, 'c'), hogst(del(l, 'h'), p.n), lagst(del(l, 'l'), p.n)),
    }),
  },
  {
    id: 'roc',
    namn: 'Utveckling',
    grupp: 'Fart',
    om: 'Kursens förändring i procent över perioden. Momentum är det enda av fartmåtten med tydligt stöd i forskning, över månader och inte dagar.',
    plats: 'egen',
    falt: [LANGD(120)],
    linjer: [{ nyckel: 'v', namn: 'Utveckling, %' }],
    nivaer: [0],
    rakna: (l, p) => ({ v: l.map((x, i) => (i < p.n ? null : (x.c / l[i - p.n].c - 1) * 100)) }),
  },
  {
    id: 'adx',
    namn: 'ADX',
    grupp: 'Trend',
    om: 'Hur stark trenden är, oavsett håll. Under 20 finns ingen trend att följa. De streckade linjerna visar vilket håll som vinner.',
    plats: 'egen',
    kraver: 'spann',
    falt: [LANGD(14)],
    linjer: [{ nyckel: 'v', namn: 'ADX' }, { nyckel: 'upp', namn: 'Uppåt', stil: 'streckad' }, { nyckel: 'ner', namn: 'Nedåt', stil: 'streckad' }],
    nivaer: [20],
    rakna: (l, p) => {
      const steg = (riktning: 1 | -1): Serie =>
        l.map((x, i) => {
          if (i === 0) return null;
          const u = x.h - l[i - 1].h;
          const n = l[i - 1].l - x.l;
          return riktning === 1 ? (u > n && u > 0 ? u : 0) : n > u && n > 0 ? n : 0;
        });
      const spann = wilder([null, ...rorelse(l).slice(1)], p.n);
      const upp = ihop((a, b) => (b === 0 ? 0 : (100 * a) / b), wilder(steg(1), p.n), spann);
      const ner = ihop((a, b) => (b === 0 ? 0 : (100 * a) / b), wilder(steg(-1), p.n), spann);
      return { v: wilder(ihop((a, b) => (a + b === 0 ? 0 : (100 * Math.abs(a - b)) / (a + b)), upp, ner), p.n), upp, ner };
    },
  },
  {
    id: 'atr',
    namn: 'ATR',
    grupp: 'Svängning',
    om: 'Hur mycket kursen brukar röra sig på en stapel, i kronor eller dollar. Bra för att sätta en stopp som inte utlöses av brus.',
    plats: 'egen',
    kraver: 'spann',
    falt: [LANGD(14)],
    linjer: [{ nyckel: 'v', namn: 'ATR' }],
    rakna: (l, p) => ({ v: atr(l, p.n) }),
  },
  {
    id: 'svangning',
    namn: 'Svängning',
    grupp: 'Svängning',
    om: 'Standardavvikelsen i den dagliga förändringen, i procent. Dubbelt så hög betyder ungefär dubbelt så stora rörelser.',
    plats: 'egen',
    falt: [LANGD(20)],
    linjer: [{ nyckel: 'v', namn: 'Svängning, %' }],
    rakna: (l, p) => ({
      v: spridning(l.map((x, i) => (i === 0 ? null : Math.log(x.c / l[i - 1].c) * 100)), p.n),
    }),
  },
  {
    id: 'bandbredd',
    namn: 'Bandbredd',
    grupp: 'Svängning',
    om: 'Hur brett Bollingerbandet är mot kursen, i procent. Ett lågt värde är en lugn period.',
    plats: 'egen',
    falt: [LANGD(20)],
    linjer: [{ nyckel: 'v', namn: 'Bandbredd, %' }],
    rakna: (l, p) => ({ v: ihop((s, m) => (400 * s) / m, spridning(del(l, 'c'), p.n), snitt(del(l, 'c'), p.n)) }),
  },
  {
    id: 'volym',
    namn: 'Volym',
    grupp: 'Volym',
    om: 'Hur mycket som handlats, med ett snitt. En rörelse på hög volym har fler bakom sig.',
    plats: 'egen',
    kraver: 'volym',
    falt: [LANGD(20, 'Snitt')],
    linjer: [{ nyckel: 'v', namn: 'Volym', stil: 'staplar' }, { nyckel: 'snitt', namn: 'Snitt' }],
    rakna: (l, p) => ({ v: del(l, 'v'), snitt: snitt(del(l, 'v'), p.n) }),
  },
  {
    id: 'obv',
    namn: 'OBV',
    grupp: 'Volym',
    om: 'Volymen läggs till på uppdagar och dras ifrån på neddagar. Stiger den medan kursen står still köper någon i det tysta.',
    plats: 'egen',
    kraver: 'volym',
    falt: [],
    linjer: [{ nyckel: 'v', namn: 'OBV' }],
    rakna: (l) => {
      let nu = 0;
      return { v: l.map((x, i) => (nu += i === 0 ? 0 : Math.sign(x.c - l[i - 1].c) * (x.v ?? 0))) };
    },
  },
  {
    id: 'mfi',
    namn: 'MFI',
    grupp: 'Volym',
    om: 'RSI med volymen inräknad. Visar om pengarna följer med kursen.',
    plats: 'egen',
    kraver: 'volym',
    falt: [LANGD(14)],
    linjer: [{ nyckel: 'v', namn: 'MFI' }],
    nivaer: [20, 80],
    rakna: (l, p) => {
      const x = typiskt(l);
      const flode = (riktning: 1 | -1): Serie =>
        l.map((s, i) => (i === 0 || s.v === null ? null : Math.sign(x[i]! - x[i - 1]!) === riktning ? x[i]! * s.v : 0));
      return { v: ihop((u, n) => (u + n === 0 ? 50 : (100 * u) / (u + n)), summan(flode(1), p.n), summan(flode(-1), p.n)) };
    },
  },
  {
    id: 'cmf',
    namn: 'Chaikins flöde',
    grupp: 'Volym',
    om: 'Om volymen kommit när kursen stängt högt eller lågt i dagens spann. Över noll är köparna starkast.',
    plats: 'egen',
    kraver: 'volym',
    falt: [LANGD(20)],
    linjer: [{ nyckel: 'v', namn: 'Flöde' }],
    nivaer: [0],
    rakna: (l, p) => {
      const v = del(l, 'v');
      const f: Serie = l.map((x) => (x.v === null ? null : x.h === x.l ? 0 : ((2 * x.c - x.h - x.l) / (x.h - x.l)) * x.v));
      return { v: ihop((a, b) => a / b, summan(f, p.n), summan(v, p.n)) };
    },
  },
];

export const verktyget = (id: string): Verktyg | undefined => VERKTYG.find((v) => v.id === id);

/** Fälten med sina förval, och det som skrivits in rättat till det tillåtna spannet. */
export const installt = (v: Verktyg, p: Record<string, number> = {}): Record<string, number> =>
  Object.fromEntries(
    v.falt.map((f) => {
      const x = p[f.nyckel];
      const ok = Number.isFinite(x) ? Math.min(f.hogst, Math.max(f.minst, x)) : f.forval;
      return [f.nyckel, f.steg ? ok : Math.round(ok)];
    }),
  );

/** Om källans kurser räcker till verktyget. */
export const gar = (v: Verktyg, l: Ljus[]): boolean =>
  v.kraver === 'volym' ? l.some((x) => x.v) : v.kraver === 'spann' ? l.some((x) => x.h !== x.l) : true;

/** Heikin-Ashi: utjämnade staplar som är lättare att läsa en trend i. Priserna är inte riktiga. */
export function heikin(l: Ljus[]): Ljus[] {
  let fore: Ljus | null = null;
  return l.map((x) => {
    const c = (x.o + x.h + x.l + x.c) / 4;
    const o: number = fore ? (fore.o + fore.c) / 2 : (x.o + x.c) / 2;
    fore = { ...x, o, c, h: Math.max(x.h, o, c), l: Math.min(x.l, o, c) };
    return fore;
  });
}
