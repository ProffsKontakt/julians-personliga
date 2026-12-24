import { hamtaAktier, hamtaFonder } from '@/lib/marknad/hamta';
import type { Papper, Slag } from '@/lib/marknad/papper';
import { requireUser, supabaseServer } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const maxDuration = 120;

/** Källan läses högst en gång på så här lång tid, hur många gånger man än frågar. */
const FARSK = 6 * 3600_000;
const NAMN: Record<Slag, string> = { fond: 'Fonderna', aktie: 'Aktierna' };

/** Läser alla fonder och aktier, sätter poäng och sparar dem som den inloggade användaren. */
export async function POST() {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  const db = await supabaseServer();
  const { data: lage, error } = await db.rpc('marknadslage');
  if (error) {
    console.error('marknadslage', error.code);
    return Response.json({ error: 'databas', message: 'Databasen svarade inte. Försök igen om en stund.' }, { status: 502 });
  }
  const gammal = (slag: Slag) =>
    !lage.some((l) => l.slag === slag && Date.now() - Date.parse(l.uppdaterad) < FARSK);

  // Var för sig: faller den ena källan ska den andra ändå bli färsk.
  const byt = async (slag: Slag, hamta: () => Promise<Papper[]>): Promise<string | null> => {
    if (!gammal(slag)) return null;
    try {
      const rader = await hamta();
      const svar = await db.rpc('skriv_marknad', { p_slag: slag, p_rader: rader as unknown as Record<string, unknown>[] });
      if (svar.error) throw new Error(`skriv_marknad ${svar.error.code} ${svar.error.message}`);
      console.info('marknad', { slag, antal: rader.length });
      return null;
    } catch (e) {
      console.error('marknad', slag, e);
      return NAMN[slag];
    }
  };
  // Efter varandra, så att källan aldrig får fler samtidiga frågor än en lista kräver.
  const fel = [await byt('fond', hamtaFonder), await byt('aktie', hamtaAktier)].filter((f) => f !== null);
  return fel.length === 2
    ? Response.json(
        { error: 'kalla', message: 'Fonderna och aktierna gick inte att hämta just nu. Försök igen om en stund.' },
        { status: 502 },
      )
    : Response.json({ fel });
}
