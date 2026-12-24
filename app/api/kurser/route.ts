import { avanzakurser, valutakurser } from '@/lib/avanza';
import { kurserFor } from '@/lib/fonder/kallor';
import { isinLista, medInloggning } from '@/lib/fonder/svar';
import { VALUTOR, type Kurs, type Kurssvar, type Vardepapper } from '@/lib/kurstolk';

export const runtime = 'nodejs';
export const maxDuration = 60;

/** Kurser för fonder, aktier och ETF:er, och valutakurser när det behövs. */
export async function POST(request: Request) {
  return medInloggning(async (): Promise<Kurssvar> => {
    const kropp = (await request.json().catch(() => null)) as { papper?: unknown; valutor?: unknown } | null;
    const papper = lista(kropp?.papper);

    // Fondbolagens egna listor först. Avanza tar resten.
    const isin = papper.flatMap((p) => (p.isin ? [p.isin] : []));
    const [egna, valutor] = await Promise.all([
      isin.length ? kurserFor(isin) : { kurser: [], fel: [] },
      kropp?.valutor
        ? valutakurser().catch((e) => {
            console.error('valutakurser', e);
            return null;
          })
        : null,
    ]);
    const kurser: Kurs[] = papper.flatMap((p) => {
      const k = egna.kurser.find((x) => x.isin === p.isin && (!p.valuta || x.valuta === p.valuta));
      const valuta = VALUTOR.find((v) => v === k?.valuta);
      return k && valuta ? [{ nyckel: p.nyckel, kurs: k.kurs, valuta, datum: k.datum }] : [];
    });
    const klara = new Set(kurser.map((k) => k.nyckel));
    const rest = await avanzakurser(papper.filter((p) => !klara.has(p.nyckel)));

    return {
      kurser: [...kurser, ...rest.kurser],
      saknas: rest.saknas,
      valutor,
      fel: [...(rest.fel ? ['Avanza'] : []), ...(kropp?.valutor && !valutor ? ['Riksbanken'] : [])],
    };
  });
}

/** Högst 60 värdepapper ur en okänd kropp. */
function lista(v: unknown): Vardepapper[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 60).flatMap((p) => {
    if (typeof p?.nyckel !== 'string' || p.nyckel.length > 60) return [];
    const isin = isinLista([p.isin])[0];
    const ticker = typeof p.ticker === 'string' && /^[\w .-]{1,20}$/.test(p.ticker) ? p.ticker : undefined;
    return isin || ticker
      ? [{ nyckel: p.nyckel, isin, ticker, valuta: VALUTOR.find((x) => x === p.valuta) }]
      : [];
  });
}
