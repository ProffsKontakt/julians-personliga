import 'server-only';
import { unstable_cache } from 'next/cache';
import { noteringar } from '../avanza';
import {
  fiRader,
  fondstam,
  land,
  sektor,
  tolkaDanske,
  tolkaDanskeLista,
  tolkaFi,
  tolkaFiHuvud,
  tolkaRobur,
  traff,
  zipfiler,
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

// Arkivet är för stort för Nexts cache. Det hålls i minnet medan funktionen
// är varm, och det som plockas ur det cachas per arkiv.
let arkiv: { fil: string; data: Promise<Buffer> } | null = null;
function oppna(fil: string): Promise<Buffer> {
  if (arkiv?.fil !== fil) {
    const data = hamta(`${FI}/FondInnehavLista/download?filnamn=${encodeURIComponent(fil)}`).then(
      async (r) => Buffer.from(await r.arrayBuffer()),
    );
    arkiv = { fil, data };
    data.catch(() => (arkiv = null));
  }
  return arkiv!.data;
}

interface FiRegister {
  fonder: { isin: string; namn: string; fil: string }[];
  /** ISIN → [namn, landkod, sektorkod] för varje aktie någon svensk fond äger. */
  aktier: Record<string, [string, string, string]>;
}

const fiRegister = unstable_cache(
  async (fil: string): Promise<FiRegister> => {
    const fonder: FiRegister['fonder'] = [];
    const roster = new Map<string, Map<string, number>>();
    for (const f of zipfiler(await oppna(fil))) {
      if (!f.namn.endsWith('.xml')) continue;
      const xml = f.las();
      const { isin, namn } = tolkaFiHuvud(xml);
      if (isin) fonder.push({ isin, namn, fil: f.namn });
      for (const r of fiRader(xml)) {
        if (r.slag !== 'aktie' || !r.isin) continue;
        const v = JSON.stringify([r.namn, r.land, sektor(r.sektor) ? r.sektor : '']);
        const m = roster.get(r.isin) ?? new Map<string, number>();
        m.set(v, (m.get(v) ?? 0) + 1);
        roster.set(r.isin, m);
      }
    }
    if (fonder.length === 0) throw new Error('Okänt format från Finansinspektionen.');
    // Fondbolagen är oense om namn, land och sektor. Det vanligaste svaret gäller.
    const vanligast = (m: Map<string, number>, i: number) => {
      const n = new Map<string, number>();
      for (const [v, antal] of m) {
        const x = (JSON.parse(v) as string[])[i];
        if (x) n.set(x, (n.get(x) ?? 0) + antal);
      }
      return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
    };
    return {
      fonder,
      aktier: Object.fromEntries(
        [...roster].map(([isin, m]) => [isin, [vanligast(m, 0), vanligast(m, 1), vanligast(m, 2)]]),
      ),
    };
  },
  ['fi-register-1'],
  { revalidate: 30 * DYGN },
);

const fiFond = unstable_cache(
  async (arkivfil: string, fil: string): Promise<Fondinnehav> => {
    for (const f of zipfiler(await oppna(arkivfil))) if (f.namn === fil) return tolkaFi(f.las());
    throw new Error('Fonden saknas i arkivet.');
  },
  ['fi-fond-1'],
  { revalidate: 30 * DYGN },
);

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
  const fond = await finn(isin);
  if (!fond) return null;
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
