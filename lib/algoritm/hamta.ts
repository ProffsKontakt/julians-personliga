import 'server-only';
import { unstable_cache } from 'next/cache';
import { kryptoljus } from '../krypto/hamta';
import { tolkaEcb } from '../kurstolk';
import { iTur } from '../marknad/hamta';
import type { Db } from '../repo';
import type { AlgoritmpostRow } from '../supabase/types';
import { avanzaljus } from '../teknik/hamta';
import type { Ljus } from '../teknik/verktyg.ts';
import { today } from '../utils';
import type { Omgangsinnehall } from './beslut.ts';
import { avrakna, laget, type Lage, type Post, type Posttyp, type Vaxel } from './konto.ts';
import { INDEX } from './utbud.ts';

const ECB = process.env.ECB_URL ?? 'https://www.ecb.europa.eu';
/** Längre bak behövs aldrig. Kontot kan inte vara äldre än funktionen. */
const FORST = '2026-12-01';

const ecbDagar = unstable_cache(
  async () => {
    const res = await fetch(`${ECB}/stats/eurofxref/eurofxref-hist.xml`, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`ECB svarade ${res.status}.`);
    const alla = tolkaEcb(await res.text()).map((d) => ({ dag: d.datum, eur: d.kurser.EUR / d.kurser.USD, sek: 1 / d.kurser.USD }));
    return alla.filter((d, i) => d.dag >= FORST || i === alla.length - 1);
  },
  ['algoritm-ecb-1', ECB],
  { revalidate: 6 * 3600 },
);

/** ECB:s kurs dagen före, eftersom dagens sätts först på eftermiddagen. */
export async function vaxlingen(): Promise<Vaxel> {
  const dagar = await ecbDagar();
  return (valuta, dag) => {
    if (valuta === 'USD') return 1;
    const d = dagar.findLast((x) => x.dag < dag) ?? dagar[0];
    return valuta === 'EUR' ? d.eur : d.sek;
  };
}

export const dagsljus = (typ: Posttyp, id: string): Promise<Ljus[]> =>
  typ === 'krypto' ? kryptoljus(id, '1d') : avanzaljus(false, id, 'dag');

const nr = (v: number | null) => (v === null ? null : Number(v));
const post = (r: AlgoritmpostRow): Post => ({
  id: r.id, omgang: r.omgang, papper: r.papper, typ: r.typ, namn: r.namn, valuta: r.valuta, beslutad: r.beslutad, belopp: Number(r.belopp),
  stopp: Number(r.stopp), motiv: r.motiv, status: r.status,
  kopDag: r.kop_dag, kopKurs: nr(r.kop_kurs), kopVaxel: nr(r.kop_vaxel), kopAvgift: nr(r.kop_avgift), antal: nr(r.antal),
  saljBeslutad: r.salj_beslutad, saljMotiv: r.salj_motiv, saljDag: r.salj_dag, saljKurs: nr(r.salj_kurs),
  saljVaxel: nr(r.salj_vaxel), saljAvgift: nr(r.salj_avgift), saljOrsak: r.salj_orsak,
});

export interface Omgang {
  id: string;
  skapad: string;
  version: number;
  kostnad: number;
  innehall: Omgangsinnehall;
}

export interface Algoritmsvar {
  konto: { start: number; dag: string; takt: number; pausad: boolean; senaste: string | null; kor: boolean };
  lage: Lage;
  poster: Post[];
  omgangar: Omgang[];
  /** Vad alla omgångar och breda granskningar kostat hos modellens leverantör, i dollar. */
  driftkostnad: number;
}

/** Så länge en omgång kan hålla på innan låset släpps. */
export const KORTID = 6 * 60_000;
const fel = (error: { message: string } | null, vad: string) => {
  if (error) throw new Error(`${vad}: ${error.message}`);
};

/**
 * Läser kontot, räknar av det som hänt sedan sist och sparar det. Varje kurs är låst i databasen
 * när den väl skrivits. Svarar någon källa inte skrivs ingenting: en saknad kurs får aldrig bli en
 * affär till fel pris.
 */
export async function lasAlgoritmen(db: Db): Promise<(Algoritmsvar & { kurser: Map<string, Ljus[]>; vaxel: Vaxel }) | null> {
  const [k, p, o, b] = await Promise.all([
    db.from('algoritmkonton').select('*').maybeSingle(),
    db.from('algoritmposter').select('*').order('skapad').order('id').limit(1000),
    db.from('algoritmomgangar').select('id, skapad, version, kostnad, innehall').order('skapad', { ascending: false }).order('id').limit(400),
    db.from('algoritmbredd').select('dag, status, kors_sedan, kostnad').order('dag', { ascending: false }).limit(400),
  ]);
  fel(k.error ?? p.error ?? o.error ?? b.error, 'Kontot gick inte att läsa');
  if (!k.data) return null;
  const konto = k.data;
  const start = Number(konto.start);
  let poster = (p.data ?? []).map(post);

  const papper = [...new Map(poster.filter((x) => x.status !== 'struken').map((x) => [x.papper, x])).values()];
  const [vaxel, index, ljus] = await Promise.all([
    vaxlingen(),
    dagsljus('etf', INDEX),
    iTur(papper, async (x) => [x.papper, await dagsljus(x.typ, x.papper)] as const),
  ]).catch((e) => {
    console.error('algoritm kurser', e);
    throw new Error('Kurserna gick inte att hämta. Inga affärer räknas förrän de är tillbaka.');
  });
  const kurser = new Map(ljus);
  const idag = today();

  const andrade = new Map(avrakna(start, poster, kurser, vaxel, idag).map((x) => [x.id, x]));
  if (andrade.size > 0) {
    const innan = new Map(poster.map((x) => [x.id, x.status]));
    // Raderna ändras bara om ingen annan hunnit före, och databasen vägrar ändra ett köp som skett.
    const svar = await Promise.all(
      [...andrade.values()].map((x) =>
        db
          .from('algoritmposter')
          .update({
            status: x.status, kop_dag: x.kopDag, kop_kurs: x.kopKurs, kop_vaxel: x.kopVaxel, kop_avgift: x.kopAvgift, antal: x.antal,
            salj_dag: x.saljDag, salj_kurs: x.saljKurs, salj_vaxel: x.saljVaxel, salj_avgift: x.saljAvgift, salj_orsak: x.saljOrsak,
          })
          .eq('id', x.id)
          .eq('status', innan.get(x.id)!),
      ),
    );
    fel(svar.find((s) => s.error)?.error ?? null, 'Affärerna gick inte att spara');
    poster = poster.map((x) => andrade.get(x.id) ?? x);
  }

  const dag = today(new Date(konto.skapad));
  return {
    konto: {
      start, dag, takt: konto.takt, pausad: konto.pausad, senaste: konto.senaste,
      kor: [konto.kors_sedan, ...(b.data ?? []).filter((r) => r.status === 'kor').map((r) => r.kors_sedan)].some((t) => !!t && Date.now() - Date.parse(t) < KORTID),
    },
    lage: laget({ start, dag }, poster, kurser, index, vaxel, idag),
    poster,
    omgangar: (o.data ?? []).map((r) => ({ ...r, kostnad: Number(r.kostnad) })),
    driftkostnad: [...(o.data ?? []), ...(b.data ?? [])].reduce((a, r) => a + Number(r.kostnad), 0),
    kurser,
    vaxel,
  };
}
