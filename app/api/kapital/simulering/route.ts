import { farSimulera, harNyckel, simuleringen } from '@/lib/simulering/hamta';
import { requireUser } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

const nej = (status: number, error: string, message: string) => Response.json({ error, message }, { status });

/** Handelsregeln testad bakåt. Bara för den som äger nyckeln till kurserna. */
export async function GET() {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  if (!farSimulera(auth.userId)) {
    return nej(403, 'ej_behorig', 'Kurserna i testet får bara visas för den som äger nyckeln till dem, och det är inte det här kontot.');
  }
  if (!harNyckel()) return nej(503, 'nyckel_saknas', 'TIINGO_API_KEY saknas på servern. Lägg in den i Vercel och publicera om.');
  try {
    const svar = await simuleringen();
    console.info('simulering klar');
    return Response.json(svar, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    console.error('simulering', e);
    return nej(502, 'kalla', 'Kurserna gick inte att hämta just nu. Försök igen om en stund.');
  }
}
