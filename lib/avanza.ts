import 'server-only';
import { unstable_cache } from 'next/cache';
import {
  fondrad,
  ranterad,
  tolkaFondfakta,
  tolkaRantebana,
  indexrad,
  kpifrad,
  nivarad,
  tolkaFred,
  tolkaSerie,
  valutarad,
  type Observation,
} from './fakta';
import {
  tolkaAvslut,
  tolkaEcb,
  tolkaNav,
  tolkaNoteringar,
  tolkaRiksbank,
  valjNotering,
  type Kurs,
  type Valutor,
  type Vardepapper,
} from './kurstolk';
import { today } from './utils';

/**
 * Kurser för aktier, ETF:er och fonder från Avanzas öppna webbsidor, och
 * valutakurser från Riksbanken med ECB i reserv. Ingen nyckel.
 *
 * Avanzas adresser är inte ett utlovat API. De kan ändras utan förvarning, och
 * därför kastar tolkarna hellre än gissar. Då ligger den senast sparade kursen
 * kvar, med sitt datum.
 */
const AVANZA = process.env.AVANZA_URL ?? 'https://www.avanza.se/_api';
const MINUT = 60;
const TIMME = 60 * MINUT;

/** Källan nekade eller svarade inte. Något annat än ett svar som inte gick att tolka. */
class Svarsfel extends Error {}

async function hamta(url: string, init?: RequestInit): Promise<Response> {
  const vard = new URL(url).hostname;
  const res = await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(10_000) }).catch((cause) => {
    throw new Svarsfel(`${vard} svarade inte.`, { cause });
  });
  if (!res.ok) throw new Svarsfel(`${vard} svarade ${res.status}.`);
  return res;
}
const json = async (url: string, init?: RequestInit): Promise<unknown> => (await hamta(url, init)).json();

export const noteringar = unstable_cache(
  async (query: string) =>
    tolkaNoteringar(
      await json(`${AVANZA}/search/filtered-search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, searchFilter: { types: [] }, pagination: { from: 0, size: 10 } }),
      }),
    ),
  ['avanza-notering-1', AVANZA],
  { revalidate: 24 * TIMME },
);

const avslut = unstable_cache(
  async (id: string) => tolkaAvslut(await json(`${AVANZA}/market-guide/stock/${id}/quote`)),
  ['avanza-avslut-1', AVANZA],
  { revalidate: 5 * MINUT },
);
const nav = unstable_cache(
  async (id: string) => tolkaNav(await json(`${AVANZA}/fund-guide/guide/${id}`)),
  ['avanza-nav-1', AVANZA],
  { revalidate: TIMME },
);

export async function avanzakurser(papper: Vardepapper[]) {
  const kurser: Kurs[] = [];
  const saknas: { nyckel: string; valutor: string[] }[] = [];
  let fel = false;
  // Fyra åt gången, så att en stor portfölj inte ser ut som en attack.
  for (let i = 0; i < papper.length; i += 4) {
    await Promise.all(
      papper.slice(i, i + 4).map(async (v) => {
        try {
          const n = valjNotering(await noteringar(v.isin ?? v.ticker!.replace(/\.\w\w$/, '').replace(/-/g, ' ')), v);
          if (!n.vald) return void saknas.push({ nyckel: v.nyckel, valutor: n.valutor });
          const { id, typ, valuta } = n.vald;
          kurser.push({ nyckel: v.nyckel, valuta, ...(await (typ === 'fond' ? nav : avslut)(id)) });
        } catch (e) {
          console.error('avanza', v.isin ?? v.ticker, e);
          fel = true;
        }
      }),
    );
  }
  return { kurser, saknas, fel };
}

// Testerna pekar om de här två. Adressen är med i nyckeln, så att svaren aldrig blandas.
const RIKSBANK = process.env.RIKSBANK_URL ?? 'https://api.riksbank.se';
const ECB = process.env.ECB_URL ?? 'https://www.ecb.europa.eu';

export const riksbanken = unstable_cache(
  async () => tolkaRiksbank(await json(`${RIKSBANK}/swea/v1/Observations/Latest/ByGroup/130`)),
  ['riksbanken-1', RIKSBANK],
  { revalidate: 3 * TIMME },
);
const ecb = unstable_cache(
  async () => tolkaEcb(await (await hamta(`${ECB}/stats/eurofxref/eurofxref-hist-90d.xml`)).text()),
  ['ecb-1', ECB],
  { revalidate: 3 * TIMME },
);

/**
 * Riksbanken nekar den som frågar för ofta, och appens server delar adress med
 * andra. ECB:s kurser är desamma samma dag, så de får svara i stället.
 */
export const valutakurser = (): Promise<Valutor> =>
  riksbanken().catch(async (e) => {
    console.error('riksbanken', e);
    return (await ecb()).at(-1)!;
  });

/* Fakta till omvärldsbilden ------------------------------------------- */

const serie = unstable_cache(
  async (id: string, fran: string): Promise<Observation[]> =>
    tolkaSerie(await json(`${RIKSBANK}/swea/v1/Observations/${id}/${fran}`)),
  ['riksbanken-serie-1', RIKSBANK],
  { revalidate: 3 * TIMME },
);
const rantebana = unstable_cache(
  async () => tolkaRantebana(await json(`${RIKSBANK}/monetary_policy_data/v1/forecasts?series=SEQRATENAYNA`)),
  ['riksbanken-rantebana-1', RIKSBANK],
  { revalidate: 12 * TIMME },
);
const fondfakta = unstable_cache(
  async (isin: string) => {
    const n = (await noteringar(isin)).find((x) => x.typ === 'fond');
    if (!n) return null;
    const f = tolkaFondfakta(await json(`${AVANZA}/fund-guide/guide/${n.id}`));
    return f.isin === isin ? f : null;
  },
  ['avanza-fondfakta-1', AVANZA],
  { revalidate: 6 * TIMME },
);

const borsindex = unstable_cache(
  async (id: string, namn: string) => indexrad(await json(`${AVANZA}/market-index/${id}`), namn),
  ['avanza-index-1', AVANZA],
  { revalidate: TIMME },
);
const kpif = unstable_cache(
  async () =>
    kpifrad(
      await json('https://api.scb.se/OV0104/v1/doris/sv/ssd/PR/PR0101/PR0101G/KPIF2020', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: [
            { code: 'ContentsCode', selection: { filter: 'all', values: ['*'] } },
            { code: 'Tid', selection: { filter: 'top', values: ['2'] } },
          ],
          response: { format: 'json' },
        }),
      }),
    ),
  ['scb-kpif-1'],
  { revalidate: 12 * TIMME },
);
const fred = unstable_cache(
  async (id: string, fran: string): Promise<Observation[]> => {
    const res = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${fran}`, {
      cache: 'no-store',
      // Nodes eget namn får 503 till svar.
      headers: { 'User-Agent': 'marknadsdata/1.0' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`FRED svarade ${res.status}.`);
    return tolkaFred(await res.text());
  },
  ['fred-2'],
  { revalidate: 6 * TIMME },
);
const STATSRANTOR = [
  ['SEGVB2YC', 'Svensk statsränta 2 år'],
  ['SEGVB10YC', 'Svensk statsränta 10 år'],
  ['DEGVB10Y', 'Tysk statsränta 10 år'],
] as const;
const FRED = [
  ['DGS10', 'Amerikansk statsränta 10 år', ' %'],
  ['DFEDTARU', 'USA:s styrränta, övre gräns', ' %'],
  ['ECBDFR', 'ECB:s inlåningsränta', ' %'],
  ['VIXCLS', 'VIX, börsens oro i USA', ''],
  ['DCOILBRENTEU', 'Brentolja, dollar per fat', ''],
] as const;

const INDEX = [
  ['633079', 'Stockholmsbörsen med utdelningar (OMXSGI)'],
  ['19002', 'OMXS30'],
  ['18981', 'Tyska DAX'],
  ['2115335', 'USA, 500 stora bolag (Nasdaq US 500)'],
  ['155541', 'Nasdaq 100'],
  ['18997', 'Japanska Nikkei'],
] as const;

/**
 * Kronan, räntorna, inflationen, börserna och varje fonds egna siffror, som text.
 * En källa som inte svarar utelämnas: då får modellen söka upp det i stället.
 *
 * Riksbanken frågas en serie i taget, viktigast först, och lämnas i fred så fort
 * den nekat. Utan nyckel tål den bara några få frågor i minuten.
 */
export async function marknadsfakta(isin: string[]): Promise<string> {
  const idag = today();
  const fran = `${Number(idag.slice(0, 4)) - 1}-12-15`;
  const forsok = async (jobb: () => Promise<string | null>) =>
    jobb().catch((e) => {
      console.error('marknadsfakta', e);
      return null;
    });
  let nekad = false;
  let ko: Promise<unknown> = Promise.resolve();
  const iKo = <T,>(jobb: () => Promise<T>): Promise<T | null> => {
    const svar = ko.then(() =>
      nekad
        ? null
        : jobb().catch((e) => {
            nekad ||= e instanceof Svarsfel;
            console.error('marknadsfakta', e);
            return null;
          }),
    );
    ko = svar;
    return svar;
  };
  const styrranta = iKo(() => serie('SECBREPOEFF', fran));
  const prognos = iKo(rantebana);
  const valuta = (['USD', 'EUR'] as const).map((v) => [v, iKo(() => serie(`SEK${v}PMI`, fran))] as const);
  const statsrantor = STATSRANTOR.map(([id, namn]) => [namn, iKo(() => serie(id, fran))] as const);

  const rader = await Promise.all([
    ...valuta.map(([v, svar]) =>
      forsok(async () =>
        valutarad(v === 'USD' ? 'En amerikansk dollar' : 'En euro', (await svar) ?? (await ecb()).map((d) => ({ datum: d.datum, varde: d.kurser[v] }))),
      ),
    ),
    forsok(async () => {
      const nu = (await styrranta)?.at(-1);
      return nu ? ranterad(nu, await prognos, idag) : null;
    }),
    ...statsrantor.map(([namn, svar]) => forsok(async () => {
      const s = await svar;
      return s && nivarad(namn, s);
    })),
    ...FRED.map(([id, namn, enhet]) => forsok(async () => nivarad(namn, await fred(id, fran), enhet))),
    forsok(kpif),
    ...INDEX.map(([id, namn]) => forsok(() => borsindex(id, namn))),
    ...isin.slice(0, 12).map((i) => forsok(async () => {
      const f = await fondfakta(i);
      return f && fondrad(f);
    })),
  ]);
  return rader.filter(Boolean).join('\n');
}
