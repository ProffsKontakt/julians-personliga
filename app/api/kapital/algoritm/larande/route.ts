import { lasAlgoritmen } from '@/lib/algoritm/hamta';
import { larsvaret } from '@/lib/algoritm/larhamta';
import { requireUser, supabaseServer } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const maxDuration = 120;

/** Betygen, skuggkontona och kraven. En egen rutt, eftersom den läser många kurser och kontot inte ska vänta på dem. */
export async function POST() {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  try {
    const db = await supabaseServer();
    const nu = await lasAlgoritmen(db);
    return Response.json(nu ? await larsvaret(db, nu) : null);
  } catch (e) {
    console.error('algoritm larande', e);
    return Response.json({ error: 'larande', message: e instanceof Error ? e.message : 'Något gick fel. Försök igen.' }, { status: 502 });
  }
}
