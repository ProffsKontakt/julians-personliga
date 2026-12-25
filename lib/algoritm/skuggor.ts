import type { Ljus } from '../teknik/verktyg.ts';
import { avrakna, dagarMellan, kontanter, laget, resultat, VILA, type Kurser, type Motiv, type Post, type Vaxel } from './konto.ts';
import type { Betyg } from './larande.ts';
import { lott } from './lott.ts';

/*
 * Fem skuggkonton som handlar samma dagar och med samma avgifter, efter fasta regler. Fyra väljer bland alla
 * aktier i den breda granskningen. Ett väljer bland dem som gick vidare till sökningarna, med de betyg de fick
 * efteråt: slår det inte de andra är sökningarna inte värda sin kostnad.
 *
 * De kostar inget extra hos modellen och räknas om från början varje gång, ur betyg som inte går att
 * ändra. Reglerna är bestämda innan något är känt. Ändras en regel är det ett nytt konto med ett nytt
 * id, aldrig en justering av ett gammalt: annars väljer man den som råkade passa.
 */

export const SKUGGSTART = 10_000;
const PLATSER = 20;
const NYA = 3;
/** Bara de högst rankade per omgång är valbara, så att antalet kurser att hämta hålls nere. */
const VALBARA = 8;

/** Betygen från den breda granskningen, och de som sattes efter sökningarna. */
export interface Underlag {
  bred: Betyg[];
  djup: Betyg[];
}

interface Regel {
  id: string;
  namn: string;
  text: string;
  kalla: keyof Underlag;
  /** Högst först. `null` betyder att aktien inte går att köpa. */
  rang: (b: Betyg) => number | null;
  dagar: number;
  stopp: number;
}

const trodd = (b: Betyg) => (b.sannolikhet > 50 ? b.sannolikhet : null);
export const REGLER: Regel[] = [
  { id: 'modell-lugn', namn: 'Efter sökningarna', text: 'De högsta betygen när nyheterna är lästa. Behåller i tolv veckor.', kalla: 'djup', rang: trodd, dagar: 84, stopp: 20 },
  { id: 'bred-lugn', namn: 'Breda betyg, lugn', text: 'De högsta betygen av alla. Behåller i tolv veckor.', kalla: 'bred', rang: trodd, dagar: 84, stopp: 20 },
  { id: 'bred-snabb', namn: 'Breda betyg, snabb', text: 'Samma betyg. Behåller i fyra veckor, med tätare stopp.', kalla: 'bred', rang: trodd, dagar: 28, stopp: 12 },
  { id: 'bred-poang', namn: 'Poängen, utan AI', text: 'Högst poäng av alla. Behåller i tolv veckor.', kalla: 'bred', rang: (b) => b.poang, dagar: 84, stopp: 20 },
  { id: 'bred-slump', namn: 'Slumpen', text: 'Lottar bland alla. Behåller i tolv veckor.', kalla: 'bred', rang: (b) => lott(`${b.dag}:${b.papper}`), dagar: 84, stopp: 20 },
];

export interface Skugga {
  id: string;
  /** Procent sedan start, efter avgifter, och världsindex under samma tid. */
  utveckling: number;
  index: number;
  fall: number;
  innehav: number;
  avslutade: number;
  vinster: number;
}

const valbara = (o: Betyg[], r: Regel): Betyg[] =>
  o
    .flatMap((b) => {
      const v = r.rang(b);
      return v === null ? [] : [{ b, v }];
    })
    .sort((x, y) => y.v - x.v || x.b.papper.localeCompare(y.b.papper))
    .slice(0, VALBARA)
    .map((x) => x.b);

const perOmgang = (betyg: Betyg[]) => [...Map.groupBy(betyg, (b) => b.omgang).values()];

/** Papperen som något av kontona kan ha köpt. */
export const skuggpapper = (u: Underlag): string[] => {
  const omgangar = { bred: perOmgang(u.bred), djup: perOmgang(u.djup) };
  return [...new Set(REGLER.flatMap((r) => omgangar[r.kalla].flatMap((o) => valbara(o, r).map((b) => b.papper))))];
};

const MOTIV: Motiv = { tes: '', skal: [], fel: '', dagar: 0, overtygelse: 'medel', kallor: [] };

export function skuggkonto(r: Regel, betyg: Betyg[], kurser: Kurser, index: Ljus[], vaxel: Vaxel, idag: string): Skugga | null {
  const omgangar = perOmgang(betyg).sort((a, b) => a[0].dag.localeCompare(b[0].dag));
  if (omgangar.length === 0) return null;
  const start = omgangar[0][0].dag;
  let poster: Post[] = [];
  let raknat = '';
  const rakna = (dag: string) => {
    const nya = new Map(avrakna(SKUGGSTART, poster, kurser, vaxel, dag, raknat).map((p) => [p.id, p]));
    raknat = dag;
    poster = poster.map((p) => nya.get(p.id) ?? p);
  };
  for (const o of omgangar) {
    const dag = o[0].dag;
    rakna(dag);
    poster = poster.map((p) => (p.status === 'oppen' && dagarMellan(p.kopDag!, dag) >= r.dagar ? { ...p, status: 'saljs', saljBeslutad: dag } : p));
    const agda = poster.filter((p) => p.status === 'oppen' || p.status === 'vantar' || p.status === 'saljs');
    let platser = Math.min(NYA, PLATSER - agda.filter((p) => p.status !== 'saljs').length);
    const varde = laget({ start: SKUGGSTART, dag: start }, poster, kurser, [], vaxel, dag).varde;
    let pengar = kontanter(SKUGGSTART, poster, dag) - poster.filter((p) => p.status === 'vantar').reduce((a, p) => a + p.belopp, 0);
    const belopp = varde / PLATSER;
    for (const b of valbara(o, r)) {
      if (platser <= 0 || pengar < belopp / 2) break;
      const vilar = poster.some((p) => p.papper === b.papper && p.saljDag !== null && dagarMellan(p.saljDag, dag) < VILA);
      if (vilar || agda.some((p) => p.papper === b.papper) || !kurser.get(b.papper)?.length) continue;
      platser--;
      pengar -= belopp;
      poster.push({
        id: `${b.omgang}:${b.papper}`, omgang: b.omgang, papper: b.papper, typ: 'aktie', namn: b.namn, valuta: b.valuta, beslutad: dag,
        belopp: Math.min(belopp, pengar + belopp), stopp: r.stopp, motiv: MOTIV, status: 'vantar',
        kopDag: null, kopKurs: null, kopVaxel: null, kopAvgift: null, antal: null,
        saljBeslutad: null, saljMotiv: null, saljDag: null, saljKurs: null, saljVaxel: null, saljAvgift: null, saljOrsak: null,
      });
    }
  }
  rakna(idag);
  const l = laget({ start: SKUGGSTART, dag: start }, poster, kurser, index, vaxel, idag);
  const klara = poster.filter((p) => p.status === 'stangd');
  const procent = (v: number) => Math.round((v / SKUGGSTART - 1) * 10_000) / 100;
  return {
    id: r.id, utveckling: procent(l.varde), index: procent(l.index), fall: Math.round(l.storstaFall * 100) / 100,
    innehav: l.innehav.length, avslutade: klara.length, vinster: klara.filter((p) => resultat(p) > 0).length,
  };
}

/** Alla konton, eller `null` om för många kurser saknas för att räkna rätt. */
export function skuggorna(u: Underlag, kurser: Kurser, index: Ljus[], vaxel: Vaxel, idag: string): Skugga[] | null {
  const behovs = skuggpapper(u);
  if (behovs.length === 0 || behovs.filter((p) => !kurser.get(p)?.length).length > behovs.length * 0.05) return null;
  const forst = [...u.bred, ...u.djup].reduce((a, b) => (b.dag < a ? b.dag : a), idag);
  const fran = Date.parse(forst) - 7 * 86_400_000;
  // Åratal av kurser per aktie räknas igenom för varje dag. Det mesta är före starten.
  const korta = new Map([...kurser].map(([id, l]) => [id, l.filter((x) => x.t >= fran)]));
  return REGLER.flatMap((r) => skuggkonto(r, u[r.kalla], korta, index, vaxel, idag) ?? []);
}
