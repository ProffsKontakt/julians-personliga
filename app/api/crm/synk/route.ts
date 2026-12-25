import { hamtaHubben, HubbFel } from '@/lib/crm/hubben';
import { requireUser, supabaseServer } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Hämtar hubben och skriver allt till ett bolag, som den inloggade användaren. */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  const { bolag } = ((await request.json().catch(() => null)) ?? {}) as { bolag?: unknown };
  if (typeof bolag !== 'string' || !UUID.test(bolag)) {
    return Response.json({ error: 'bolag', message: 'Inget bolag valt.' }, { status: 400 });
  }

  try {
    // Ett eget konto ger inte rätt till bolagets siffror. Frågan ställs innan
    // hubben kontaktas, och databasen ställer den igen när raderna skrivs.
    const db = await supabaseServer();
    const { data: far, error: okant } = await db.rpc('far_hubben');
    if (okant) console.error('far_hubben', okant.code);
    if (far !== true) throw new HubbFel('Ditt konto har inte tillgång till hubben.', 403);
    const { affarer, kostnader } = await hamtaHubben(auth);
    const { error } = await db.rpc('synka_hubben', {
      p_bolag: bolag,
      p_affarer: affarer,
      p_kostnader: kostnader,
    });
    if (error) {
      console.error('synka_hubben', error.code);
      throw new HubbFel(
        error.code === '23505'
          ? 'Hubben är redan kopplad till ett annat bolag. Koppla från den där först.'
          : 'Hubbens siffror gick inte att spara. Inget har ändrats här.',
      );
    }
    return Response.json({ affarer: affarer.length });
  } catch (e) {
    if (!(e instanceof HubbFel)) throw e;
    return Response.json({ error: 'hubben', message: e.message }, { status: e.status });
  }
}
