import { granskaBrett } from '@/lib/algoritm/breddhamta';
import { borsdag } from '@/lib/algoritm/larande';
import { client, errorResponse } from '@/lib/anthropic';
import { jsonMedPuls } from '@/lib/puls';
import { requireUser, supabaseServer } from '@/lib/supabase/server';
import { today } from '@/lib/utils';

export const runtime = 'nodejs';
export const maxDuration = 300;

const BUDGET = 265_000;

/**
 * Den breda granskningen, som körs före omgången och i ett eget anrop: tillsammans ryms de inte i den tid en
 * funktion får ta. Är dagens redan gjord, eller omgången redan körd, händer ingenting.
 */
export async function POST(request: Request) {
  const slut = Date.now() + BUDGET;
  try {
    const auth = await requireUser();
    if (!auth.ok) return auth.response;
    const auto = ((await request.json().catch(() => null)) as { auto?: unknown } | null)?.auto === true;
    const idag = today();
    if (auto && !borsdag(idag)) return Response.json({ kord: false });
    const db = await supabaseServer();
    const anthropic = client();

    const { data: konto, error } = await db.from('algoritmkonton').select('start, takt, pausad, senaste').maybeSingle();
    if (error) throw new Error('Databasen svarade inte. Försök igen om en stund.');
    if (!konto || (auto && konto.pausad)) return Response.json({ kord: false });
    const senast = today(new Date(Date.now() - (auto ? konto.takt : 1) * 86_400_000));
    if (konto.senaste && konto.senaste > senast) return Response.json({ kord: false });

    const tag = await db.rpc('ta_algoritmbredd', { p_dag: idag, p_auto: auto });
    if (tag.error) throw new Error('Databasen svarade inte. Försök igen om en stund.');
    if (!tag.data) return Response.json({ kord: false });
    return jsonMedPuls(granskaBrett(db, anthropic, tag.data, Number(konto.start), slut));
  } catch (e) {
    return errorResponse(e);
  }
}
