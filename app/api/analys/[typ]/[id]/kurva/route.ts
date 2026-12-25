import { analysen, kurvan } from '@/lib/analys/hamta';
import { PERIODER, type Papperstyp, type Period } from '@/lib/analys/tolka';
import { arPapper } from '@/lib/analys/underlag';
import { requireUser } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const maxDuration = 30;

/** Utvecklingen under en period, med det pappret rättvist går att jämföra med. */
export async function GET(request: Request, { params }: { params: Promise<{ typ: string; id: string }> }) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const { typ, id } = await params;
  const tid = new URL(request.url).searchParams.get('tid') as Period;
  if (!arPapper(typ, id) || !PERIODER.includes(tid)) {
    return Response.json({ error: 'papper', message: 'Kurvan finns inte.' }, { status: 404 });
  }
  try {
    const { valuta } = await analysen(typ as Papperstyp, id);
    return Response.json(await kurvan(typ as Papperstyp, id, valuta, tid));
  } catch (e) {
    console.error('analys kurva', typ, id, tid, e);
    return Response.json({ error: 'kalla', message: 'Kurvan gick inte att hämta. Försök igen om en stund.' }, { status: 502 });
  }
}
