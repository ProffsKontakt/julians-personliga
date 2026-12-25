/** Kurserna till grafen, tolkade ur källornas svar. Ren kod, hämtningen ligger i hamta.ts. */
import type { Papperstyp } from '../analys/tolka.ts';
import type { Ljus } from './verktyg.ts';

export type Graftyp = Papperstyp | 'krypto';
export type Upplosning = '10m' | 'timme' | 'dag' | 'vecka' | 'manad';

/** Fonder får en kurs om dagen, och mynten har ingen fil finare än en timme som är rimlig att hämta. */
export const UPPLOSNINGAR: Record<Graftyp, Upplosning[]> = {
  aktie: ['10m', 'timme', 'dag', 'vecka', 'manad'],
  etf: ['10m', 'timme', 'dag', 'vecka', 'manad'],
  fond: ['dag', 'vecka', 'manad'],
  krypto: ['timme', 'dag', 'vecka', 'manad'],
};

export interface Graf {
  namn: string;
  /** Tom för fonder: där är 100 kursen vid grafens början. */
  valuta: string;
  kalla: string;
  ljus: Ljus[];
}

const klocka = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
/** Svensk väggklocka som om den vore UTC, för grafen räknar bara i UTC. Hela dagar får klockan noll. */
export function svensk(t: number, heldag: boolean): number {
  const d = Object.fromEntries(klocka.formatToParts(t).map((p) => [p.type, Number(p.value)]));
  return Date.UTC(d.year, d.month - 1, d.day, heldag ? 0 : d.hour, heldag ? 0 : d.minute);
}

/** Grafen kräver stigande tid. Källan har ibland samma stapel två gånger, den sista gäller. */
export const stigande = (l: Ljus[]): Ljus[] =>
  [...l].sort((a, b) => a.t - b.t).filter((x, i, alla) => alla[i + 1]?.t !== x.t);

const tal = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Avanzas staplar för en aktie eller börshandlad fond. */
export function tolkaLjus(svar: unknown, heldag: boolean): Ljus[] {
  const rader = (svar as { ohlc?: unknown } | null)?.ohlc;
  if (!Array.isArray(rader)) throw new Error('Okänt format på kurserna från Avanza.');
  return stigande(
    rader.flatMap((r: Record<string, unknown>) => {
      const [t, o, h, l, c] = [r?.timestamp, r?.open, r?.high, r?.low, r?.close].map(tal);
      return t && o && h && l && c ? [{ t: svensk(t, heldag), o, h, l, c, v: tal(r.totalVolumeTraded) }] : [];
    }),
  );
}

/** En fond ger bara utvecklingen i procent. Den blir en kurs som börjar på 100. */
export function tolkaFondljus(svar: unknown): Ljus[] {
  const rader = (svar as { dataSerie?: unknown } | null)?.dataSerie;
  if (!Array.isArray(rader)) throw new Error('Okänt format på fondkurvan från Avanza.');
  const p = rader.flatMap((r: Record<string, unknown>) => {
    const [t, y] = [tal(r?.x), tal(r?.y)];
    return t !== null && y !== null && y > -100 ? [{ t: svensk(t, true), y: 1 + y / 100 }] : [];
  });
  return stigande(p.map(({ t, y }) => {
    const c = (100 * y) / p[0].y;
    return { t, o: c, h: c, l: c, c, v: null };
  }));
}

/** En kursfil från Binance: öppningstid, öppning, högst, lägst, stängning, volym, stängningstid, omsatt … */
export function tolkaVision(csv: string): (Ljus & { omsatt: number })[] {
  return csv.trim().split('\n').flatMap((rad) => {
    const f = rad.split(',').map(Number);
    // Äldre filer kan ha en rubrikrad.
    if (!Number.isFinite(f[0]) && /^[a-z]/i.test(rad)) return [];
    if (f.length < 8 || f.slice(0, 8).some((x) => !Number.isFinite(x)) || f[4] <= 0) throw new Error('Okänt format på kursfilen.');
    // Från 2025 står tiden i mikrosekunder.
    return [{ t: f[0] > 1e14 ? f[0] / 1000 : f[0], o: f[1], h: f[2], l: f[3], c: f[4], v: f[5], omsatt: f[7] }];
  });
}

/** Slår ihop dagar till veckor, från måndag, eller månader. */
export function samla(l: Ljus[], till: 'vecka' | 'manad'): Ljus[] {
  const ut: Ljus[] = [];
  let nyckel = '';
  for (const x of l) {
    const d = new Date(x.t);
    if (till === 'vecka') d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    const n = d.toISOString().slice(0, till === 'vecka' ? 10 : 7);
    if (n !== nyckel) {
      nyckel = n;
      ut.push({ ...x });
      continue;
    }
    const s = ut[ut.length - 1];
    s.h = Math.max(s.h, x.h);
    s.l = Math.min(s.l, x.l);
    s.c = x.c;
    s.v = s.v === null || x.v === null ? null : s.v + x.v;
  }
  return ut;
}

/** Den andra kursen vid varje stapel i den första: den senaste som var känd då. */
export function lagg(l: Ljus[], mot: Ljus[]): (number | null)[] {
  let i = -1;
  return l.map(({ t }) => {
    while (i + 1 < mot.length && mot[i + 1].t <= t) i++;
    return i < 0 ? null : mot[i].c;
  });
}
