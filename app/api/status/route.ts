import { client, errorResponse, MODEL } from '@/lib/anthropic';
import { avanzakurser, riksbanken } from '@/lib/avanza';
import { borsapiFel, kvot } from '@/lib/borsapi';
import { hamtaHubben } from '@/lib/crm/hubben';
import { kryptolista } from '@/lib/krypto/hamta';
import { requireUser } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

export interface Anslutning {
  namn: string;
  anvands: string;
  ok: boolean;
  text: string;
}

/** Provar varje extern tjänst på riktigt, från samma server som appen använder. */
export async function GET() {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;

  const prova = async (
    namn: string,
    anvands: string,
    jobb: () => Promise<string>,
    fel: (e: unknown) => Promise<string>,
  ): Promise<Anslutning> => {
    try {
      return { namn, anvands, ok: true, text: await jobb() };
    } catch (e) {
      console.error('status', namn, e);
      return { namn, anvands, ok: false, text: await fel(e) };
    }
  };
  const ur = async (svar: Response) => ((await svar.json()) as { message: string }).message;
  const nere = async () => 'Svarar inte just nu. De senast sparade kurserna gäller.';

  return Response.json({
    anslutningar: await Promise.all([
      prova(
        'Claude',
        'Kvittotolkning och omvärldsbild',
        async () => {
          // Ett riktigt anrop: en nyckel utan pengar på kontot godkänns annars.
          await client().messages.create(
            { model: MODEL, max_tokens: 16, messages: [{ role: 'user', content: 'Svara: ok' }] },
            { timeout: 30_000, maxRetries: 0 },
          );
          return 'Nyckeln fungerar.';
        },
        (e) => ur(errorResponse(e)),
      ),
      prova(
        'Hubben',
        'Affärer och månadskostnader',
        async () => `Svarar med ${(await hamtaHubben(auth)).affarer.length} affärer.`,
        async (e) => (e instanceof Error ? e.message : 'Svarar inte just nu.'),
      ),
      prova(
        'BörsAPI',
        'Rapporter, insyn och blankning',
        async () => {
          const k = await kvot();
          return `Nyckeln fungerar. ${k.remaining} av ${k.limit} sökningar kvar.`;
        },
        (e) => ur(borsapiFel(e)),
      ),
      prova(
        'Avanza',
        'Aktie- och fondkurser',
        async () => {
          const { kurser } = await avanzakurser([
            { nyckel: 'prov', isin: 'SE0000115446', valuta: 'SEK' },
          ]);
          if (!kurser[0]) throw new Error('ingen kurs');
          return `Svarar. Senaste kurs är från ${kurser[0].datum}.`;
        },
        nere,
      ),
      prova(
        'Binance Vision',
        'Kryptokurser',
        async () => `Svarar. Senaste kurs är från ${(await kryptolista())[0].dag}.`,
        async () => 'Svarar inte just nu.',
      ),
      prova(
        'Riksbanken',
        'Valutakurser',
        async () => `Svarar. Kurserna är från ${(await riksbanken()).datum}.`,
        nere,
      ),
    ]),
  });
}
