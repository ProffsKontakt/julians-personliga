import 'server-only';
import { unstable_cache } from 'next/cache';
import { iTur } from '../marknad/hamta';
import { alla, type Db } from '../repo';
import type { AlgoritmbetygRow } from '../supabase/types';
import { dagsserie } from '../teknik/hamta';
import type { Ljus } from '../teknik/verktyg.ts';
import { today } from '../utils';
import { ordnade, snittet, somBetyg, type Bredd } from './bredd.ts';
import { lasBredden } from './breddhamta';
import { INDEX } from './utbud.ts';
import { aktietaket, kraven, larandet, matUtfall, mogna, TOPP, type Affarsfacit, type Betyg, type Krav, type Larande } from './larande.ts';
import { resultat, type Post, type Vaxel } from './konto.ts';
import { skuggorna, skuggpapper, type Skugga } from './skuggor.ts';
import type { Algoritmsvar } from './hamta';

const SAMTIDIGT = 10;
const FORST = '2026-12-01';
const nr = (v: number | null) => (v === null ? null : Number(v));

/** Skuggkontona räknas om varje gång, så en kurs som är några timmar gammal rättar sig själv. */
const kortaljus = unstable_cache(
  async (id: string) => (await dagsserie(id, FORST)).filter((x) => x.t >= Date.parse(FORST)),
  ['algoritm-kort-2', process.env.AVANZA_URL ?? ''],
  { revalidate: 3 * 3600 },
);

const betyg = (r: AlgoritmbetygRow): Betyg => ({
  id: r.id, omgang: r.omgang, dag: r.dag, papper: r.papper, namn: r.namn, valuta: r.valuta, sannolikhet: Number(r.sannolikhet), poang: nr(r.poang),
  skal: r.skal, utfall: { 7: nr(r.utfall_7), 28: nr(r.utfall_28), 84: nr(r.utfall_84) },
});

/** Alla betyg och avstämningar, med de utfall som hunnit bli mätbara sedan sist. */
export async function lasLarandet(db: Db, vaxel: Vaxel): Promise<{ betyg: Betyg[]; facit: Affarsfacit[] }> {
  const [b, f] = await Promise.all([
    alla<AlgoritmbetygRow>((a, till) => db.from('algoritmbetyg').select('*').order('dag').order('id').range(a, till)),
    db.from('algoritmfacit').select('*').order('skapad').order('id').limit(1000),
  ]);
  const fel = b.error ?? f.error;
  if (fel) throw new Error(`Betygen gick inte att läsa: ${fel.message}`);
  return {
    betyg: await mat(db, b.data.map(betyg), vaxel),
    facit: (f.data ?? []).map((r) => ({ post: r.post, utfall: r.utfall, varfor: r.varfor, lardom: r.lardom, motIndex: nr(r.mot_index) })),
  };
}

/** Utfallen skrivs en gång och låses. Därför läses kurserna alltid direkt från källan. */
async function mat(db: Db, rader: Betyg[], vaxel: Vaxel): Promise<Betyg[]> {
  const idag = today();
  const nu = rader.filter((b) => mogna(b, idag).length > 0);
  if (nu.length === 0) return rader;
  const hamta = (id: string) => dagsserie(id, nu[0].dag).catch((): Ljus[] => []);
  const [index, ljus] = await Promise.all([
    hamta(INDEX),
    iTur([...new Set(nu.map((b) => b.papper))], async (id) => [id, await hamta(id)] as const, SAMTIDIGT),
  ]);
  const kurser = new Map(ljus);
  const matta = new Map<string, Betyg['utfall']>();
  for (const b of nu) {
    const utfall = { ...b.utfall };
    for (const h of mogna(b, idag)) utfall[h] = matUtfall(kurser.get(b.papper)!, index, vaxel, b.valuta, b.dag, h, idag);
    if (mogna(b, idag).some((h) => utfall[h] !== null)) matta.set(b.id, utfall);
  }
  if (matta.size === 0) return rader;
  const { error } = await db.rpc('mat_algoritmbetyg', {
    p_rader: [...matta].map(([id, u]) => ({ id, utfall_7: u[7], utfall_28: u[28], utfall_84: u[84] })),
  });
  // Det som inte gick att spara får inte heller synas. Då hade siffran kunnat bli en annan nästa gång.
  if (error) throw new Error(`Utfallen gick inte att spara: ${error.message}`);
  return rader.map((b) => ({ ...b, utfall: matta.get(b.id) ?? b.utfall }));
}

export interface Larsvar {
  larande: Larande;
  tak: { tak: number; varfor: string };
  /** `null` tills något konto har köpt, eller när för många kurser saknas. */
  skuggor: Skugga[] | null;
  facit: (Affarsfacit & { namn: string; resultat: number; dag: string })[];
  krav: Krav[];
  /** Betygen i den senaste omgången, högst först. */
  senaste: { dag: string; rader: Pick<Betyg, 'papper' | 'namn' | 'sannolikhet' | 'skal'>[] } | null;
  antal: number;
  forsta: string | null;
  /** Den breda granskningen. `null` innan den första är gjord. */
  bredd: {
    larande: Larande;
    antal: number;
    forsta: string;
    senaste: { dag: string; antal: number; rader: { papper: string; namn: string; snitt: number; lagst: number; hogst: number }[] };
  } | null;
}

const VISAS = 20;
async function breddsvaret(db: Db, alla: Bredd[], betygen: Betyg[]): Promise<Larsvar['bredd']> {
  const sist = alla.at(-1);
  if (!sist) return null;
  const topp = ordnade(sist.rader).slice(0, VISAS);
  const { data } = await db.from('marknad').select('id, namn').in('id', topp.map((r) => r[0]));
  const namn = new Map((data ?? []).map((r) => [r.id, r.namn]));
  return {
    larande: larandet(betygen, TOPP.bred),
    antal: betygen.length,
    forsta: alla[0].dag,
    senaste: {
      dag: sist.dag, antal: sist.rader.length,
      rader: topp.map(([papper, , b]) => ({ papper, namn: namn.get(papper) ?? `Aktie ${papper}`, snitt: snittet(b), lagst: Math.min(...b), hogst: Math.max(...b) })),
    },
  };
}

export async function larsvaret(db: Db, nu: Algoritmsvar & { vaxel: Vaxel }): Promise<Larsvar> {
  const [{ betyg: rader, facit }, bredden] = await Promise.all([lasLarandet(db, nu.vaxel), lasBredden(db)]);
  const underlag = { djup: rader, bred: somBetyg(bredden) };
  const papper = skuggpapper(underlag);
  const [index, ljus] = await Promise.all([
    papper.length ? kortaljus(INDEX) : [],
    iTur(papper, async (id) => [id, await kortaljus(id).catch((): Ljus[] => [])] as const, SAMTIDIGT),
  ]);
  const skuggor = skuggorna(underlag, new Map(ljus), index, nu.vaxel, today());
  const larande = larandet(rader);
  const poster = new Map<string, Post>(nu.poster.map((p) => [p.id, p]));
  const sist = rader.at(-1);
  const { lage, konto } = nu;
  return {
    larande,
    tak: aktietaket(larande),
    skuggor,
    facit: facit
      .flatMap((f) => {
        const p = poster.get(f.post);
        return p ? [{ ...f, namn: p.namn, resultat: resultat(p), dag: p.saljDag! }] : [];
      })
      .reverse(),
    krav: kraven(larande, skuggor, {
      utveckling: ((lage.varde - nu.driftkostnad) / konto.start - 1) * 100,
      index: (lage.index / konto.start - 1) * 100,
      indexFall: lage.indexFall,
      avslutade: nu.poster.filter((p) => p.status === 'stangd').length,
    }),
    senaste: sist
      ? {
          dag: sist.dag,
          rader: rader.filter((b) => b.omgang === sist.omgang).sort((a, b) => b.sannolikhet - a.sannolikhet).map(({ papper: id, namn, sannolikhet, skal }) => ({ papper: id, namn, sannolikhet, skal })),
        }
      : null,
    antal: rader.length,
    forsta: rader[0]?.dag ?? null,
    bredd: await breddsvaret(db, bredden, underlag.bred),
  };
}
