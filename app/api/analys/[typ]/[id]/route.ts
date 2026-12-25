import { analysen, gruppFor } from '@/lib/analys/hamta';
import type { Papperstyp } from '@/lib/analys/tolka';
import { arPapper } from '@/lib/analys/underlag';
import { requireUser, supabaseServer } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const maxDuration = 30;

/** Allt om ett papper, och hur det står sig mot gruppen i användarens inlästa lista. */
export async function GET(_: Request, { params }: { params: Promise<{ typ: string; id: string }> }) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const { typ, id } = await params;
  if (!arPapper(typ, id)) return Response.json({ error: 'papper', message: 'Pappret finns inte.' }, { status: 404 });
  try {
    const db = await supabaseServer();
    const [analys, grupp] = await Promise.all([
      analysen(typ as Papperstyp, id),
      // Utan gruppen går pappret fortfarande att läsa om.
      gruppFor(db, id).catch((e) => {
        console.error('analys grupp', e);
        return null;
      }),
    ]);
    return Response.json({ analys, grupp });
  } catch (e) {
    console.error('analys', typ, id, e);
    return Response.json(
      { error: 'kalla', message: 'Uppgifterna om pappret gick inte att hämta. Försök igen om en stund.' },
      { status: 502 },
    );
  }
}
