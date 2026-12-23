import { kurserFor } from '@/lib/fonder/kallor';
import { isinLista, medInloggning } from '@/lib/fonder/svar';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(request: Request) {
  return medInloggning(async () => {
    const kropp = (await request.json().catch(() => null)) as { isin?: unknown } | null;
    const isin = isinLista(kropp?.isin);
    return isin.length ? kurserFor(isin) : { kurser: [], fel: [] };
  });
}
