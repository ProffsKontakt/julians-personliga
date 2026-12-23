import 'server-only';
import { unstable_cache } from 'next/cache';
import { noteringar } from '../avanza';
import { DELAR, delFor, lasArkiv, type FiArkiv } from './arkiv';
import {
  fondstam,
  land,
  sektor,
  tolkaDanske,
  tolkaDanskeLista,
  tolkaRobur,
  traff,
  type Fondinnehav,
  type Fondkurs,
  type Innehavsrad,
} from './tolka';

/**
 * Tre öppna källor, ingen nyckel:
 *
 *  - Finansinspektionen: varje svensk fonds samtliga innehav per kvartal.
 *  - Danske Invest: dagliga kurser, fördelning per land och sektor för hela
 *    fonden men bara de tio största innehaven. En månads fördröjning.
 *  - Swedbank Robur: dagliga kurser.
 *
 * Bara ISIN och söktext når hit, aldrig antal eller belopp.
 */
const FI = 'https://www.fi.se';
const FI_LISTA = `${FI}/sv/vara-register/fondinnehav-per-kvartal/`;
const DANSKE = 'https://www.danskeinvest.se';
const ROBUR = 'https://swedbankrobur.fondlista.se/sv/nav';

const TIMME = 3600;
const DYGN = 24 * TIMME;

async function hamta(url: string): Promise<Response> {
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${new URL(url).hostname} svarade ${res.status}.`);
  return res;
}
const text = async (url: string) => (await hamta(url)).text();

/* Kurser -------------------------------------------------------------- */

const danskeLista = unstable_cache(
  async () => tolkaDanskeLista(await text(`${DANSKE}/w/show_list.return_short?p_nId=74&p_nFundgroup=74`)),
  ['danske-lista-1'],
  { revalidate: TIMME },
);
const roburLista = unstable_cache(async () => tolkaRobur(await text(ROBUR)), ['robur-lista-1'], {
  revalidate: TIMME,
});

/** Allt som gick att läsa, och namnen på de källor som inte svarade. */
async function kurslistor(): Promise<{ kurser: Fondkurs[]; fel: string[] }> {
  const svar = await Promise.allSettled([danskeLista(), roburLista()]);
  svar.forEach((s) => s.status === 'rejected' && console.error('fondkurser', s.reason));
  return {
    kurser: svar.flatMap((s) => (s.status === 'fulfilled' ? s.value : [])),
    fel: ['Danske Invest', 'Swedbank Robur'].filter((_, i) => svar[i].status === 'rejected'),
  };
}

export async function kurserFor(isin: string[]) {
  const { kurser, fel } = await kurslistor();
  return { kurser: kurser.filter((k) => isin.includes(k.isin)), fel };
}

/* Finansinspektionen --------------------------------------------------- */

const senasteFil = unstable_cache(
  async () => {
    const sida = await text(FI_LISTA);
    const filer = [...sida.matchAll(/FondInnehavLista\/download\?filnamn=(Fondinnehav_(\d{4}Q\d)_[^"&]+\.zip)/g)];
    const senast = filer.sort((a, b) => b[2].localeCompare(a[2]))[0];
    if (!senast) throw new Error('Finansinspektionens lista gick inte att läsa.');
    return senast[1];
  },
  ['fi-fil-1'],
  { revalidate: DYGN },
);

/*
 * Arkivet tar flera sekunder att hämta. Det läses därför en gång per kvartal:
 * registret och fondernas innehav cachas i delar, och `sparaArkivet()` lägger in
 * alla på en gång. Därefter räcker cachen, även för en fond ingen frågat om.
 */
let arkiv: { fil: string; data: Promise<FiArkiv> } | null = null;
function oppna(fil: string): Promise<FiArkiv> {
  if (arkiv?.fil !== fil) {
    const data = hamta(`${FI}/FondInnehavLista/download?filnamn=${encodeURIComponent(fil)}`).then(
      async (r) => lasArkiv(Buffer.from(await r.arrayBuffer())),
    );
    arkiv = { fil, data };
    data.catch(() => (arkiv = null));
  }
  return arkiv!.data;
}

const fiRegister = unstable_cache(async (fil: string) => (await oppna(fil)).register, ['fi-register-1'], {
  revalidate: 30 * DYGN,
});
const fiDel = unstable_cache(async (fil: string, del: number) => (await oppna(fil)).delar[del], ['fi-del-1'], {
  revalidate: 30 * DYGN,
});

async function fiFond(arkivfil: string, fil: string): Promise<Fondinnehav> {
  const fond = (await fiDel(arkivfil, delFor(fil)))[fil];
  if (!fond) throw new Error('Fonden saknas i arkivet.');
  return fond;
}

/** Körs efter svaret. Gör ingenting när allt redan kom ur cachen. */
export async function sparaArkivet(): Promise<void> {
  if (!arkiv) return;
  const { fil } = arkiv;
  try {
    await Promise.all([fiRegister(fil), ...Array.from({ length: DELAR }, (_, i) => fiDel(fil, i))]);
    if (arkiv?.fil === fil) arkiv = null;
  } catch (e) {
    console.error('fi-arkiv', e);
  }
}

/* Innehav -------------------------------------------------------------- */

const danskeFond = unstable_cache(
  async (id: string, namn: string): Promise<Fondinnehav> => {
    const fordelning = (typ: string) =>
      text(
        `${DANSKE}/web/show_funds.fordelinger_graf_xml?p_vColorClass=DARK&p_nFund=${id}&p_vType=${typ}&p_nId=74`,
      );
    const [sida, sektorer, lander, slag] = await Promise.all([
      text(`${DANSKE}/w/show_funds.product?p_nId=74&p_nFundgroup=74&p_nFund=${id}`),
      fordelning('SECTOR'),
      fordelning('COUNTRY'),
      fordelning('TYPE'),
    ]);
    return tolkaDanske(namn, sida, sektorer, lander, slag);
  },
  ['danske-fond-1'],
  { revalidate: DYGN },
);

/** Fonden själv, eller en annan andelsklass av samma fond. */
async function finn(isin: string, namn?: string): Promise<Fondinnehav | null> {
  const danske = await danskeLista();
  const stam = namn ? fondstam(namn) : null;
  const d =
    danske.find((f) => f.isin === isin) ??
    danske.find((f) => stam && f.isin.slice(0, 2) === isin.slice(0, 2) && fondstam(f.namn) === stam);
  if (d) return danskeFond(d.danskeId!, d.namn);
  if (/^(LU|DK)/.test(isin)) return null;

  const fil = await senasteFil();
  const { fonder } = await fiRegister(fil);
  const eget = stam ?? fondstam((await kurserFor([isin])).kurser[0]?.namn ?? '');
  const f = fonder.find((x) => x.isin === isin) ?? fonder.find((x) => eget && fondstam(x.namn) === eget);
  return f ? fiFond(fil, f.fil) : null;
}

/**
 * En fond med de fonder den i sin tur äger utbytta mot deras innehav, ett
 * steg ner. Det som inte går att följa blir kvar som okänt.
 */
export async function genomlys(isin: string): Promise<Fondinnehav | null> {
  const kalla = await finn(isin);
  if (!kalla) return null;
  // Vikterna läggs till nedan. Originalet delas med andra frågor.
  const fond = structuredClone(kalla);
  const bolag = new Map<string, Innehavsrad>();
  const lagg = (r: Innehavsrad, vikt: number) => {
    const nyckel = r.isin ?? r.namn;
    const b = bolag.get(nyckel);
    if (b) b.andel += r.andel * vikt;
    else bolag.set(nyckel, { ...r, andel: r.andel * vikt });
  };
  fond.bolag.forEach((b) => lagg(b, 1));

  const under = await Promise.all(
    fond.fonder.map((f) => (f.isin ? finn(f.isin, f.namn).catch(() => null) : null)),
  );
  under.forEach((u, i) => {
    if (!u) return;
    const vikt = fond.fonder[i].andel;
    u.bolag.forEach((b) => lagg(b, vikt));
    // Danskes land och sektor är redan genomlysta av dem själva.
    if (fond.kalla === 'danske') return;
    for (const del of ['sektorer', 'lander'] as const) {
      for (const [k, a] of Object.entries(u[del])) fond[del][k] = (fond[del][k] ?? 0) + a * vikt;
    }
  });
  return { ...fond, bolag: [...bolag.values()].sort((a, b) => b.andel - a.andel).slice(0, 150) };
}

/** Land och sektor för direktägda aktier. Saknas aktien är svaret null. */
export async function aktiefakta(isin: string[]) {
  const { aktier } = await fiRegister(await senasteFil());
  return Object.fromEntries(
    isin.map((i) => {
      const a = aktier[i];
      return [i, a ? { land: land(a[1]), sektor: sektor(a[2]) } : null];
    }),
  );
}

/* Sökning -------------------------------------------------------------- */

export interface Soktraff {
  isin: string;
  namn: string;
  typ: 'fond' | 'aktie' | 'etf';
  sub: string;
  kurs?: Pick<Fondkurs, 'kurs' | 'valuta' | 'datum'>;
}

export async function sok(fraga: string): Promise<{ traffar: Soktraff[]; fel: string[] }> {
  const [{ kurser, fel }, fi] = await Promise.all([
    kurslistor(),
    senasteFil()
      .then(fiRegister)
      .catch((e) => {
        console.error('fi-register', e);
        return null;
      }),
  ]);
  if (!fi) fel.push('Finansinspektionen');

  const medKurs = new Set(kurser.map((k) => k.isin));
  const isinfraga = fraga.replace(/\s/g, '').toUpperCase();
  const poang = (isin: string, namn: string, forkortat: boolean) =>
    isin === isinfraga ? 99 : traff(fraga, namn, forkortat);

  const fonder = [
    ...kurser.map((k) => ({
      p: poang(k.isin, k.namn, true),
      t: {
        isin: k.isin,
        namn: k.namn,
        typ: 'fond' as const,
        sub: `Fond · ${k.isin}`,
        kurs: { kurs: k.kurs, valuta: k.valuta, datum: k.datum },
      },
    })),
    ...(fi?.fonder ?? [])
      .filter((f) => !medKurs.has(f.isin))
      .map((f) => ({
        p: poang(f.isin, f.namn, true),
        t: {
          isin: f.isin,
          namn: f.namn,
          typ: 'fond' as const,
          sub: `Fond · ${f.isin}`,
        },
      })),
  ];
  const aktier = Object.entries(fi?.aktier ?? {}).map(([isin, [namn, l, s]]) => ({
    p: poang(isin, namn, false),
    t: {
      isin,
      namn,
      typ: 'aktie' as const,
      sub: ['Aktie', land(l), sektor(s)].filter(Boolean).join(' · '),
    },
  }));
  const topp = <T extends { p: number }>(l: T[], n: number) =>
    l
      .filter((x) => x.p > 0)
      .sort((a, b) => b.p - a.p)
      .slice(0, n);
  const traffar: Soktraff[] = [...topp(fonder, 8), ...topp(aktier, 8)].map((x) => x.t);
  // Börshandlade fonder och utländska papper som ingen svensk fond äger.
  if (traffar.length === 0 && /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isinfraga)) {
    const n = await noteringar(isinfraga).catch((e) => {
      console.error('avanza', e);
      fel.push('Avanza');
      return [];
    });
    if (n[0]) {
      traffar.push({
        isin: isinfraga,
        namn: n[0].titel.replace(/ \([^()]+\)$/, ''),
        typ: n[0].typ,
        sub: `${{ aktie: 'Aktie', etf: 'ETF', fond: 'Fond' }[n[0].typ]} · ${isinfraga}`,
      });
    }
  }
  return { traffar, fel };
}
