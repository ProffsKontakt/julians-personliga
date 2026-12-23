import { after } from 'next/server';
import { aktiefakta, genomlys, sparaArkivet } from '@/lib/fonder/kallor';
import { isinLista, medInloggning } from '@/lib/fonder/svar';

export const runtime = 'nodejs';
export const maxDuration = 60;

/** Vad fonderna äger, och land och sektor för direktägda aktier. */
export async function POST(request: Request) {
  return medInloggning(async () => {
    const kropp = (await request.json().catch(() => null)) as { fonder?: unknown; aktier?: unknown } | null;
    const fonder = isinLista(kropp?.fonder);
    const aktier = isinLista(kropp?.aktier);
    const fel: string[] = [];
    const forsok = async <T,>(isin: string[], jobb: () => Promise<T>, annars: T) =>
      jobb().catch((e) => {
        console.error('innehav', e);
        fel.push(...isin);
        return annars;
      });
    const [f, a] = await Promise.all([
      Promise.all(fonder.map(async (i) => [i, await forsok([i], () => genomlys(i), null)] as const)),
      aktier.length ? forsok(aktier, () => aktiefakta(aktier), {}) : {},
    ]);
    after(sparaArkivet);
    return { fonder: Object.fromEntries(f), aktier: a, fel };
  });
}
