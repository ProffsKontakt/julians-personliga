import { lasAlgoritmen } from '@/lib/algoritm/hamta';
import { requireUser, supabaseServer } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

/** Startar kontot, ändrar takten eller läser läget. Svaret är alltid hela läget, eller `null` innan kontot startats. */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const k = ((await request.json().catch(() => null)) ?? {}) as { gor?: unknown; takt?: unknown; pausad?: unknown };
  const takt = k.takt === 1 || k.takt === 7 ? k.takt : undefined;
  try {
    const db = await supabaseServer();
    if (k.gor === 'starta') {
      const { error } = await db.from('algoritmkonton').insert({ user_id: auth.userId, takt: takt ?? 7 });
      // 23505: kontot finns redan, startat från en annan telefon.
      if (error && error.code !== '23505') throw new Error(`Kontot gick inte att starta: ${error.message}`);
    } else if (k.gor === 'andra') {
      const pausad = typeof k.pausad === 'boolean' ? k.pausad : undefined;
      const { error } = await db.from('algoritmkonton').update({ takt, pausad }).eq('user_id', auth.userId);
      if (error) throw new Error(`Ändringen gick inte att spara: ${error.message}`);
    }
    const svar = await lasAlgoritmen(db);
    if (!svar) return Response.json(null);
    const { kurser: _, vaxel: __, ...ut } = svar;
    return Response.json(ut);
  } catch (e) {
    console.error('algoritm', e);
    return Response.json({ error: 'algoritm', message: e instanceof Error ? e.message : 'Något gick fel. Försök igen.' }, { status: 502 });
  }
}
