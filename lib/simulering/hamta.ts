import 'server-only';
import { unstable_cache } from 'next/cache';
import { tolkaEcb } from '../kurstolk';
import { FONDER, marknaden, REGEL, simulera, tolkaKurser, type Dagskurs, type Simulering } from './regel.ts';

/**
 * Tiingos gratisvillkor gäller eget bruk, och kurserna får inte visas för någon annan.
 * Därför är det bara kontot i TIINGO_ANVANDARE som når dem. Saknas variabeln når ingen dem.
 */
export const farSimulera = (userId: string): boolean => !!userId && process.env.TIINGO_ANVANDARE === userId;
export const harNyckel = (): boolean => !!process.env.TIINGO_API_KEY;

const TIINGO = process.env.TIINGO_URL ?? 'https://api.tiingo.com';
const ECB = process.env.ECB_URL ?? 'https://www.ecb.europa.eu';

async function text(url: string, headers?: Record<string, string>): Promise<string> {
  const res = await fetch(url, { cache: 'no-store', headers, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${new URL(url).host} svarade ${res.status}.`);
  return res.text();
}
const tiingo = (vag: string) => text(TIINGO + vag, { Authorization: `Token ${process.env.TIINGO_API_KEY}` });

const kurser = async (id: string): Promise<Dagskurs[]> =>
  tolkaKurser(
    await tiingo(`/tiingo/daily/${id}/prices?startDate=${REGEL.hamtas}&format=csv&columns=date,adjClose`),
    `${REGEL.hamtas.slice(0, 7)}-31`,
  );

/** Räknas om två gånger om dygnet. Då räcker gratiskontots femtio frågor i timmen långt. */
export const simuleringen = unstable_cache(
  async (): Promise<Simulering> => {
    const [usd, ...fonder] = await Promise.all([
      text(`${ECB}/stats/eurofxref/eurofxref-hist.xml`).then((x) => tolkaEcb(x).map((v): Dagskurs => [v.datum, v.kurser.USD])),
      ...FONDER.map((f) => kurser(f.id)),
    ]);
    return simulera(marknaden(fonder, usd));
  },
  ['simulering-1', TIINGO, JSON.stringify([REGEL, FONDER])],
  { revalidate: 12 * 3600 },
);
