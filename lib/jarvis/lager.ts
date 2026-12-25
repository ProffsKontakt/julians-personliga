import { lasTips } from '../marknad/lager';
import type { Papper } from '../marknad/papper';
import type { Db } from '../repo';
import type { SamtalRow } from '../supabase/types';
import type { Holding, Tips } from '../types';
import type { Samtalsrad } from './bibliotek';

export type Replik = Omit<SamtalRow, 'user_id'>;
export interface Minne {
  skapad: string;
  /** Pappret, när frågan ställdes i analysen. */
  namn: string | null;
  fraga: string;
  svar: string;
}

function check(error: { message: string } | null, vad: string): void {
  if (error) throw new Error(`${vad}: ${error.message}`);
}

/** Ett samtal, äldst först. */
export async function lasSamtal(db: Db, trad: string, antal = 60): Promise<Replik[]> {
  const { data, error } = await db
    .from('samtal')
    .select('id, trad, skapad, fraga, svar, belopp, kallor, forslag')
    .eq('trad', trad)
    .order('skapad', { ascending: false })
    .order('id')
    .limit(antal);
  check(error, 'Kunde inte läsa samtalet');
  return (data ?? []).reverse();
}

/** Det senaste samtalet, om det finns något. */
export async function senasteSamtalet(db: Db): Promise<{ trad: string; skapad: string } | null> {
  const { data, error } = await db.from('samtal').select('trad, skapad').order('skapad', { ascending: false }).order('id').limit(1);
  check(error, 'Kunde inte läsa samtalen');
  return data?.[0] ?? null;
}

export async function raderaSamtal(db: Db, trad: string): Promise<void> {
  const { error } = await db.from('samtal').delete().eq('trad', trad);
  check(error, 'Kunde inte ta bort samtalet');
}

export const SAMTAL_PER_SIDA = 40;

/** Biblioteket, senaste först. `fore` är `senast` på den sista raden man redan har. */
export async function lasBiblioteket(db: Db, sok: string, fore: string | null): Promise<Samtalsrad[]> {
  const { data, error } = await db.rpc('samtalslista', { p_sok: sok.trim(), p_fore: fore, p_antal: SAMTAL_PER_SIDA });
  check(error, 'Kunde inte läsa biblioteket');
  return data ?? [];
}

/** Det som sagts tidigare om samma sak, i andra samtal. Går det inte att läsa svaras det ändå. */
export async function lasMinnet(db: Db, fraga: string, trad: string): Promise<Minne[]> {
  const { data, error } = await db.rpc('samtalsminne', { p_fraga: fraga, p_trad: trad });
  if (error) console.error('samtalsminne', error.code, error.message);
  return data ?? [];
}

/** Listornas siffror om det som ägs, och de senaste tipsen. Saknas de går det att svara ändå. */
export async function marknadslaget(db: Db, innehav: Holding[]): Promise<{ marknad: Map<string, Papper>; tips: Tips[] }> {
  const isin = [...new Set(innehav.flatMap((h) => (h.isin ? [h.isin] : [])))];
  const [rader, tips] = await Promise.all([
    isin.length ? db.from('marknad').select('*').in('isin', isin) : { data: [], error: null },
    lasTips(db).catch(() => ({ tips: [] as Tips[] })),
  ]);
  if (rader.error) console.error('marknad', rader.error.message);
  const marknad = new Map<string, Papper>();
  for (const r of rader.data ?? []) {
    // Samma papper handlas på flera börser. Det ägda är det i innehavets valuta.
    if (r.isin && innehav.some((h) => h.isin === r.isin && h.currency === r.valuta)) marknad.set(r.isin, { ...r, kurs: Number(r.kurs) });
  }
  return { marknad, tips: tips.tips };
}
