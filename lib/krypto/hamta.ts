import 'server-only';
import { unstable_cache } from 'next/cache';
import { zipfiler } from '../fonder/tolka.ts';
import { tolkaVision } from '../teknik/ljus.ts';
import type { Ljus } from '../teknik/verktyg.ts';
import { MYNT, type Myntrad } from './mynt.ts';

/*
 * Binance Vision: öppna filer med ett dygn eller en månad i varje, i UTC och mot USDT.
 * Villkoren tillåter eget bruk och lagring, men en modell får inte behålla datan. Därför
 * skickas de här kurserna aldrig till modellen. Dagens kurs finns inte förrän i morgon.
 */
const VISION = process.env.VISION_URL ?? 'https://data.binance.vision';
const DYGN = 86_400_000;

type Rad = Ljus & { omsatt: number };

/** `null` när filen inte finns: myntet handlades inte då, eller så är den inte publicerad än. */
async function fil(id: string, langd: 'daily' | 'monthly', steg: '1d' | '1h', nar: string): Promise<Rad[] | null> {
  const res = await fetch(`${VISION}/data/spot/${langd}/klines/${id}USDT/${steg}/${id}USDT-${steg}-${nar}.zip`, {
    // En fil ändras inte när den väl finns. Ett nej sparas aldrig.
    next: { revalidate: 30 * 86_400 },
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Binance svarade ${res.status}.`);
  const [f] = zipfiler(Buffer.from(await res.arrayBuffer()));
  return tolkaVision(f.las());
}

const dagen = (t: number) => new Date(t).toISOString().slice(0, 10);
const manaden = (bak: number, nu = new Date()) => new Date(Date.UTC(nu.getUTCFullYear(), nu.getUTCMonth() - bak, 1));

/** En hel månad, ur månadsfilen eller dag för dag tills den är publicerad. */
async function manad(id: string, steg: '1d' | '1h', bak: number): Promise<Rad[] | null> {
  const start = manaden(bak);
  // Månadsfilen kommer en dryg vecka in i nästa månad.
  if (bak > 0) {
    const hel = await fil(id, 'monthly', steg, start.toISOString().slice(0, 7));
    if (hel || bak > 2) return hel;
  }
  const slut = Math.min(manaden(bak - 1).getTime(), Date.now() - DYGN);
  const dagar: Promise<Rad[] | null>[] = [];
  for (let t = start.getTime(); t < slut; t += DYGN) dagar.push(fil(id, 'daily', steg, dagen(t)));
  const alla = (await Promise.all(dagar)).flatMap((d) => d ?? []);
  return alla.length ? alla : null;
}

async function las(id: string, steg: '1d' | '1h'): Promise<Ljus[]> {
  const ANTAL = 24;
  const delar: Rad[][] = [];
  // Timmar läses för tre månader, dagar så långt bak som myntet handlats.
  for (let fran = 0; ; fran += ANTAL) {
    const omgang = await Promise.all(Array.from({ length: steg === '1h' ? 3 : ANTAL }, (_, i) => manad(id, steg, fran + i)));
    delar.unshift(...omgang.reverse().flatMap((m) => (m ? [m] : [])));
    if (steg === '1h' || omgang[0] === null) break;
  }
  const ljus = delar.flat().map(({ omsatt: _, ...l }) => l);
  if (ljus.length === 0) throw new Error(`Inga kurser för ${id}.`);
  return ljus;
}
const sparat = unstable_cache((id: string, steg: '1d' | '1h', _dag: string) => las(id, steg), ['krypto-ljus-1', VISION], { revalidate: 3600 });
export const kryptoljus = (id: string, steg: '1d' | '1h') => sparat(id, steg, dagen(Date.now()));

/** Alla mynt med kurs och utveckling. Fem små filer per mynt, och de flesta ligger redan sparade. */
const lista = unstable_cache(
  async (_dag: string): Promise<Myntrad[]> => {
    // Gårdagens filer kommer några timmar in på dygnet.
    let senast = Date.now() - DYGN;
    if (!(await fil('BTC', 'daily', '1d', dagen(senast)))) senast -= DYGN;
    const rader = await Promise.all(
      Object.entries(MYNT).map(async ([id, namn]) => {
        try {
          const [nu, ...da] = await Promise.all([0, 1, 7, 30, 365].map((bak) => fil(id, 'daily', '1d', dagen(senast - bak * DYGN))));
          if (!nu?.[0]) return null;
          const { c, omsatt } = nu[0];
          const [d1, v1, m1, ar1] = da.map((x) => (x?.[0] ? (c / x[0].c - 1) * 100 : null));
          return { id, namn, kurs: c, dag: dagen(senast), omsatt: omsatt / 1e6, d1, v1, m1, ar1 };
        } catch (e) {
          console.error('krypto', id, e);
          return null;
        }
      }),
    );
    const ut = rader.filter((r) => r !== null);
    if (ut.length === 0) throw new Error('Inga kurser från Binance.');
    return ut;
  },
  ['krypto-lista-1', VISION],
  { revalidate: 3600 },
);
export const kryptolista = () => lista(dagen(Date.now()));
