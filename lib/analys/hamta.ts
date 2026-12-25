import 'server-only';
import { unstable_cache } from 'next/cache';
import type { Db } from '../repo';
import { INDEXFOND } from '../marknad/uppfoljning';
import { today } from '../utils';
import { gruppen, type Grupp } from './grupp.ts';
import { jamfor, tolkaAktie, tolkaEtf, tolkaFond, tolkaKurva, type Analys, type Papperstyp, type Period, type Punkt } from './tolka.ts';

/** Samma förbehåll som i lib/avanza.ts: inget utlovat API, så tolkarna kastar. */
const AVANZA = process.env.AVANZA_URL ?? 'https://www.avanza.se/_api';
const MINUT = 60;

async function json(vag: string): Promise<unknown> {
  const res = await fetch(AVANZA + vag, { cache: 'no-store', signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(`Avanza svarade ${res.status} på ${vag.split('?')[0]}.`);
  return res.json();
}
const prova = (vag: string) =>
  json(vag).catch((e) => {
    console.error('analys', e);
    return null;
  });

async function las(typ: Papperstyp, id: string): Promise<Analys> {
  if (typ === 'fond') return tolkaFond(await json(`/fund-guide/guide/${id}`), id);
  if (typ === 'etf') {
    const [grund, detaljer] = await Promise.all([json(`/market-etf/${id}`), prova(`/market-etf/${id}/details`)]);
    return tolkaEtf({ grund, detaljer });
  }
  const [grund, kurs, detaljer, insyn, nyheter] = await Promise.all([
    json(`/stock-guide/${id}`),
    json(`/stock-guide/${id}/quote`),
    prova(`/stock-guide/${id}/details`),
    prova(`/market-insider-transactions/transactions/${id}`),
    prova(`/stock-guide/news/${id}`),
  ]);
  return tolkaAktie(
    { grund, kurs, detaljer, insyn, nyheter },
    { idag: today(), fran: today(new Date(Date.now() - 365 * 86_400_000)) },
  );
}

export const analysen = unstable_cache(las, ['analys-1', AVANZA], { revalidate: 5 * MINUT });

/** Gruppen pappret jämförs med, ur användarens egen inlästa lista. */
export async function gruppFor(db: Db, id: string): Promise<Grupp | null> {
  const { data, error } = await db.from('marknad').select('slag, grupp').in('id', [id]).limit(1);
  if (error) throw new Error('Databasen svarade inte.');
  const jag = data?.[0];
  if (!jag) return null;
  const svar = await db
    .from('marknad')
    .select('id, namn, poang, delar, tal')
    .eq('slag', jag.slag)
    .eq('grupp', jag.grupp)
    .order('poang', { ascending: false, nullsFirst: false })
    .order('id')
    .limit(1000);
  if (svar.error) throw new Error('Databasen svarade inte.');
  return gruppen(jag.slag, jag.grupp, id, svar.data ?? []);
}

/* Kurvan ---------------------------------------------------------------- */

const TID: Record<Period, string> = { '1m': 'one_month', '1a': 'one_year', '3a': 'three_years', '5a': 'five_years', allt: 'infinity' };
const serie = unstable_cache(
  async (fond: boolean, id: string, tid: Period): Promise<Punkt[]> =>
    tolkaKurva(await json(fond ? `/fund-guide/chart/${id}/${TID[tid]}` : `/price-chart/stock/${id}?timePeriod=${TID[tid]}`)),
  ['analys-kurva-1', AVANZA],
  { revalidate: 15 * MINUT },
);

/**
 * Det pappret jämförs med, i samma valuta och räknat på samma sätt. Aktier mot
 * ett börsindex utan utdelningar, fonder i kronor mot en global indexfond. Finns inget
 * rättvist att jämföra med blir det ingen jämförelse.
 */
const JAMFORELSE: Record<string, { fond: boolean; id: string; namn: string }> = {
  'fond|SEK': { fond: true, id: '878733', namn: INDEXFOND.namn },
  'etf|SEK': { fond: true, id: '878733', namn: INDEXFOND.namn },
  'etf|USD': { fond: false, id: '2115335', namn: 'USA, 500 stora' },
  'aktie|SEK': { fond: false, id: '19002', namn: 'OMXS30' },
  'aktie|USD': { fond: false, id: '2115335', namn: 'USA, 500 stora' },
};

export interface Kurva {
  punkter: (Punkt & { ref?: number })[];
  jamfort: string | null;
}

export async function kurvan(typ: Papperstyp, id: string, valuta: string, tid: Period): Promise<Kurva> {
  const mot = JAMFORELSE[`${typ}|${valuta}`];
  const [punkter, index] = await Promise.all([
    serie(typ === 'fond', id, tid),
    mot && mot.id !== id ? serie(mot.fond, mot.id, tid).catch(() => []) : [],
  ]);
  const ref = jamfor(punkter, index);
  return ref ? { punkter: punkter.map((p, i) => ({ ...p, ref: ref[i] })), jamfort: mot.namn } : { punkter, jamfort: null };
}
