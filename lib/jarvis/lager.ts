import { lasTips } from '../marknad/lager';
import type { Papper } from '../marknad/papper';
import type { Db } from '../repo';
import type { SamtalRow } from '../supabase/types';
import type { Holding, Tips } from '../types';

export type Replik = Omit<SamtalRow, 'user_id'>;

function check(error: { message: string } | null, vad: string): void {
  if (error) throw new Error(`${vad}: ${error.message}`);
}

/** De senaste frågorna och svaren, äldst först. */
export async function lasSamtal(db: Db, antal = 40): Promise<Replik[]> {
  const { data, error } = await db
    .from('samtal')
    .select('id, skapad, fraga, svar, belopp, kallor')
    .order('skapad', { ascending: false })
    .order('id')
    .limit(antal);
  check(error, 'Kunde inte läsa samtalet');
  return (data ?? []).reverse();
}

export async function rensaSamtal(db: Db): Promise<void> {
  // Databasen kräver ett villkor, och RLS begränsar till de egna raderna.
  const { error } = await db.from('samtal').delete().not('id', 'is', null);
  check(error, 'Kunde inte rensa samtalet');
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
