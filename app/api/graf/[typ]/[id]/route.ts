import { arPapper } from '@/lib/analys/underlag';
import { arMynt } from '@/lib/krypto/mynt';
import { requireUser } from '@/lib/supabase/server';
import { grafen } from '@/lib/teknik/hamta';
import { UPPLOSNINGAR, type Graftyp, type Upplosning } from '@/lib/teknik/ljus';

export const runtime = 'nodejs';
export const maxDuration = 60;

/** Staplarna till grafen, i den upplösning som valts. */
export async function GET(request: Request, { params }: { params: Promise<{ typ: string; id: string }> }) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const { typ, id } = await params;
  const u = (new URL(request.url).searchParams.get('u') ?? 'dag') as Upplosning;
  if (!(typ === 'krypto' ? arMynt(id) : arPapper(typ, id)) || !UPPLOSNINGAR[typ as Graftyp].includes(u)) {
    return Response.json({ error: 'papper', message: 'Grafen finns inte.' }, { status: 404 });
  }
  try {
    return Response.json(await grafen(typ as Graftyp, id, u));
  } catch (e) {
    console.error('graf', typ, id, u, e);
    return Response.json({ error: 'kalla', message: 'Kurserna gick inte att hämta. Försök igen om en stund.' }, { status: 502 });
  }
}
