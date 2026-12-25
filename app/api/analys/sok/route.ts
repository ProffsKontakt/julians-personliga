import { noteringar } from '@/lib/avanza';
import { sokMynt } from '@/lib/krypto/mynt';
import { requireUser } from '@/lib/supabase/server';

export const runtime = 'nodejs';

/** Aktier, börshandlade fonder, fonder och kryptovalutor som matchar ett namn, en ticker eller ett ISIN. */
export async function GET(request: Request) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const q = new URL(request.url).searchParams.get('q')?.replace(/\s+/g, ' ').trim().slice(0, 80) ?? '';
  if (q.length < 2) return Response.json({ traffar: [], mynt: [] });
  try {
    return Response.json({ traffar: await noteringar(q), mynt: sokMynt(q) });
  } catch (e) {
    console.error('analys sok', e);
    return Response.json({ error: 'kalla', message: 'Sökningen svarade inte. Försök igen om en stund.' }, { status: 502 });
  }
}
