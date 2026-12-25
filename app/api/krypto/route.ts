import { kryptolista } from '@/lib/krypto/hamta';
import { requireUser } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

/** De största kryptovalutorna, med gårdagens kurs och hur de gått. */
export async function GET() {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  try {
    return Response.json({ mynt: await kryptolista() });
  } catch (e) {
    console.error('krypto', e);
    return Response.json({ error: 'kalla', message: 'Kryptokurserna gick inte att hämta. Försök igen om en stund.' }, { status: 502 });
  }
}
