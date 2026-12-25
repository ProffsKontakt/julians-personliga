import 'server-only';
import { unstable_cache } from 'next/cache';
import { analysen } from '../analys/hamta';
import { kryptoljus } from '../krypto/hamta';
import { MYNT } from '../krypto/mynt.ts';
import { samla, tolkaFondljus, tolkaLjus, type Graf, type Graftyp, type Upplosning } from './ljus.ts';

/** Samma förbehåll som i lib/avanza.ts: inget utlovat API, så tolkarna kastar. */
const AVANZA = process.env.AVANZA_URL ?? 'https://www.avanza.se/_api';

/** Så långt bak som källan ger varje upplösning. */
const AKTIE: Record<Upplosning, string> = {
  '10m': 'timePeriod=one_week&resolution=ten_minutes',
  timme: 'timePeriod=one_month&resolution=hour',
  dag: 'timePeriod=five_years&resolution=day',
  vecka: 'timePeriod=infinity&resolution=week',
  manad: 'timePeriod=infinity&resolution=month',
};

/** Direkt från källan. För den som ska spara ett värde och inte får läsa en gammal kopia. */
export async function farskaljus(fond: boolean, id: string, u: Upplosning) {
  const vag = fond ? `/fund-guide/chart/${id}/${u === 'dag' ? 'one_year' : 'infinity'}` : `/price-chart/stock/${id}?${AKTIE[u]}`;
  const res = await fetch(AVANZA + vag, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Avanza svarade ${res.status} på grafen.`);
  const svar = await res.json();
  if (!fond) return tolkaLjus(svar, u !== '10m' && u !== 'timme');
  return u === 'manad' ? samla(tolkaFondljus(svar), 'manad') : tolkaFondljus(svar);
}

export const avanzaljus = unstable_cache(farskaljus, ['graf-1', AVANZA], { revalidate: 10 * 60 });

export async function grafen(typ: Graftyp, id: string, u: Upplosning): Promise<Graf> {
  if (typ === 'krypto') {
    const l = await kryptoljus(id, u === 'timme' ? '1h' : '1d');
    return { namn: MYNT[id], valuta: 'USD', kalla: 'Binance Vision', ljus: u === 'vecka' || u === 'manad' ? samla(l, u) : l };
  }
  const [a, ljus] = await Promise.all([analysen(typ, id), avanzaljus(typ === 'fond', id, u)]);
  return { namn: a.namn, valuta: typ === 'fond' ? '' : a.valuta, kalla: 'Avanza', ljus };
}
