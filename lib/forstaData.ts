import 'server-only';
import { loadAll } from './repo';
import { supabaseServer } from './supabase/server';
import type { HubState } from './types';

const TALAMOD = 1_500;

/**
 * Läser allt innan sidan ritas, så att siffrorna finns i den första bilden.
 * Servern står bredvid databasen och frågar på några hundradelar; telefonen
 * behövde hämta koden, starta den och först sedan fråga själv. Läsningen går
 * som den inloggade användaren, genom RLS.
 *
 * Dröjer det eller går fel svarar den `null`. Då skickas skalet direkt, och
 * klienten läser själv och visar det riktiga felet.
 */
export async function forstaData(userId: string): Promise<HubState | null> {
  try {
    const db = await supabaseServer();
    return await Promise.race([
      loadAll(db, userId),
      new Promise<null>((klar) => setTimeout(klar, TALAMOD, null)),
    ]);
  } catch (e) {
    console.error('Förhandsläsningen misslyckades:', e instanceof Error ? e.message : e);
    return null;
  }
}
