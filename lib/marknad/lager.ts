import type { Db } from '../repo';
import type { FragaRow, MarknadRow, TipsRow } from '../supabase/types';
import type { Tips, Tipsstatus } from '../types';
import type { Papper, Slag } from './papper';
import type { Tipsinnehall } from './tipsschema';
import { INDEXFOND } from './uppfoljning';

/*
 * Läsningarna för köptipsen. De ligger utanför HubState: tusentals papper ska
 * inte följa med varje gång appen öppnas. Ett läsfel kastas, som i lib/repo.ts.
 */

export interface Marknadslage {
  slag: Slag;
  grupp: string;
  antal: number;
  bedomda: number;
  uppdaterad: string;
}

export interface Sokning {
  slag: Slag;
  grupp: string;
  text: string;
  sortering: Sortering;
  /** Gränser för källans siffror. Ett papper som saknar siffran faller bort. */
  granser?: Grans[];
}
export interface Grans {
  nyckel: string;
  minst?: number;
  hogst?: number;
}

/** Kolumn och om störst ska stå först. `tal->` är källans siffror. */
export const SORTERING = {
  poang: ['poang', false],
  ar1: ['tal->ar1', false],
  ar3: ['tal->ar3', false],
  avgift: ['tal->avgift', true],
  pe: ['tal->pe', true],
  utdelning: ['tal->utdelning', false],
  agare: ['tal->agare', false],
  m1: ['tal->m1', false],
  ar5: ['tal->ar5', false],
  roe: ['tal->roe', false],
  roce: ['tal->roce', false],
  svangning: ['tal->svangning', true],
  sharpe: ['tal->sharpe', false],
  borsvarde: ['tal->borsvarde', false],
  formogenhet: ['tal->formogenhet', false],
  blankning: ['tal->blankning', false],
} as const;
export type Sortering = keyof typeof SORTERING;

export const PER_SIDA = 40;

export interface Facitrad {
  slag: Slag;
  femtedel: number;
  antal: number;
  utveckling: number;
}

export type Dagspris = Pick<Papper, 'kurs' | 'kursdag'>;

function check(error: { message: string } | null, vad: string): void {
  if (error) throw new Error(`${vad}: ${error.message}`);
}

const papper = (r: MarknadRow): Papper => ({
  id: r.id,
  slag: r.slag,
  namn: r.namn,
  isin: r.isin,
  grupp: r.grupp,
  land: r.land,
  valuta: r.valuta,
  kurs: Number(r.kurs),
  kursdag: r.kursdag,
  rapport: r.rapport,
  tal: r.tal,
  poang: r.poang,
  delar: r.delar,
});

const tips = (r: TipsRow): Tips => ({
  id: r.id,
  omgang: r.omgang,
  skapad: r.skapad,
  papper: r.papper,
  slag: r.slag,
  namn: r.namn,
  isin: r.isin ?? undefined,
  grupp: r.grupp,
  valuta: r.valuta,
  poang: r.poang ?? undefined,
  kurs: Number(r.kurs),
  kursdag: r.kursdag,
  vaxelkurs: Number(r.vaxelkurs),
  indexKurs: r.index_kurs === null ? undefined : Number(r.index_kurs),
  innehall: r.innehall as Tipsinnehall,
  status: r.status,
  statusDag: r.status_dag ?? undefined,
});

export async function lasLage(db: Db): Promise<Marknadslage[]> {
  const { data, error } = await db.rpc('marknadslage');
  check(error, 'Kunde inte läsa vad som finns att välja mellan');
  return data ?? [];
}

export async function sok(db: Db, s: Sokning, fran: number): Promise<Papper[]> {
  const [kolumn, stigande] = SORTERING[s.sortering];
  let fraga = db.from('marknad').select('*').eq('slag', s.slag);
  if (s.grupp) fraga = fraga.eq('grupp', s.grupp);
  // Procent och understreck är jokertecken i sökningen, och ska vara vanliga tecken här.
  if (s.text.trim()) fraga = fraga.ilike('namn', `%${s.text.trim().replace(/[\\%_]/g, '\\$&')}%`);
  // Ett negativt P/E är en förlust, inte en billig aktie.
  if (s.sortering === 'pe') fraga = fraga.gt('tal->pe', 0);
  for (const { nyckel, minst, hogst } of s.granser ?? []) {
    if (minst !== undefined) fraga = fraga.gte(`tal->${nyckel}`, minst);
    if (hogst !== undefined) fraga = fraga.lte(`tal->${nyckel}`, hogst);
  }
  const { data, error } = await fraga
    .order(kolumn, { ascending: stigande, nullsFirst: false })
    .order('id')
    .range(fran, fran + PER_SIDA - 1);
  check(error, 'Kunde inte läsa listan');
  return (data ?? []).map(papper);
}

/** De senaste tipsen med dagens kurs. Papper som försvunnit ur listan saknar kurs. */
export async function lasTips(
  db: Db,
): Promise<{ tips: Tips[]; priser: Map<string, Dagspris>; index: Dagspris | undefined }> {
  const { data, error } = await db.from('tips').select('*').order('skapad', { ascending: false }).order('id').limit(300);
  check(error, 'Kunde inte läsa tipsen');
  const rader = (data ?? []).map(tips);
  const ids = [...new Set(rader.map((t) => t.papper))];
  const [svar, index] = await Promise.all([
    ids.length ? db.from('marknad').select('id, kurs, kursdag').in('id', ids) : { data: [], error: null },
    db.from('marknad').select('kurs, kursdag').eq('isin', INDEXFOND.isin).limit(1),
  ]);
  check(svar.error ?? index.error, 'Kunde inte läsa dagens kurser');
  const pris = (r: { kurs: number; kursdag: string }): Dagspris => ({ kurs: Number(r.kurs), kursdag: r.kursdag });
  return {
    tips: rader,
    priser: new Map((svar.data ?? []).map((r) => [r.id, pris(r)])),
    index: index.data?.[0] && pris(index.data[0]),
  };
}

export async function sattStatus(db: Db, id: string, status: Tipsstatus, dag: string): Promise<void> {
  const { error } = await db.from('tips').update({ status, status_dag: dag }).eq('id', id);
  check(error, 'Kunde inte spara');
}

/** Veckorna poängen är mätt, äldst först, och utfallet sedan den `vecka` som är vald. */
export async function lasVeckor(db: Db): Promise<string[]> {
  const { data, error } = await db.rpc('facitveckor');
  check(error, 'Kunde inte läsa mätpunkterna');
  return data ?? [];
}

export async function lasFacit(db: Db, vecka: string): Promise<Facitrad[]> {
  const { data, error } = await db.rpc('poangens_facit', { p_vecka: vecka });
  check(error, 'Kunde inte räkna facit');
  return (data ?? []).map((r) => ({ ...r, utveckling: Number(r.utveckling) }));
}

/* Frågorna om ett papper ----------------------------------------------- */

export type Fraga = Omit<FragaRow, 'user_id'>;
export type Fragehuvud = Pick<FragaRow, 'id' | 'skapad' | 'papper' | 'typ' | 'namn' | 'fraga' | 'bedomning' | 'kurs' | 'valuta'>;

/** Samtalet om ett papper, äldst först. */
export async function lasFragor(db: Db, papper: string): Promise<Fraga[]> {
  const { data, error } = await db.from('fragor').select('*').eq('papper', papper).order('skapad', { ascending: false }).order('id').limit(50);
  check(error, 'Kunde inte läsa frågorna');
  return (data ?? []).map(({ user_id: _, ...r }) => ({ ...r, kurs: Number(r.kurs) })).reverse();
}

/** Den senaste frågan om varje papper, senast först. */
export async function senasteFragor(db: Db): Promise<Fragehuvud[]> {
  const { data, error } = await db
    .from('fragor')
    .select('id, skapad, papper, typ, namn, fraga, bedomning, kurs, valuta')
    .order('skapad', { ascending: false })
    .order('id')
    .limit(100);
  check(error, 'Kunde inte läsa frågorna');
  const sedda = new Set<string>();
  return (data ?? []).filter((r) => !sedda.has(r.papper) && sedda.add(r.papper)).slice(0, 12);
}

export async function raderaFraga(db: Db, id: string): Promise<void> {
  const { error } = await db.from('fragor').delete().eq('id', id);
  check(error, 'Kunde inte ta bort frågan');
}
