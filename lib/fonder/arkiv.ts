import { fiRader, sektor, tolkaFi, tolkaFiHuvud, zipfiler, type Fondinnehav } from './tolka.ts';

/** Så många delar att var och en ryms i Nexts cache, som tar högst 2 MB. */
export const DELAR = 16;

export interface FiRegister {
  fonder: { isin: string; namn: string; fil: string }[];
  /** ISIN → [namn, landkod, sektorkod] för varje aktie någon svensk fond äger. */
  aktier: Record<string, [string, string, string]>;
}

export interface FiArkiv {
  register: FiRegister;
  /** Fondernas innehav per filnamn, uppdelade med `delFor()`. */
  delar: Record<string, Fondinnehav>[];
}

/** Vilken del en fonds innehav ligger i. */
export function delFor(fil: string): number {
  let n = 0;
  for (let i = 0; i < fil.length; i++) n = (n * 31 + fil.charCodeAt(i)) >>> 0;
  return n % DELAR;
}

/** Hela kvartalsarkivet läst en gång: registret och varje fonds innehav. */
export function lasArkiv(zip: Buffer): FiArkiv {
  const fonder: FiRegister['fonder'] = [];
  const delar: FiArkiv['delar'] = Array.from({ length: DELAR }, () => ({}));
  const roster = new Map<string, Map<string, number>>();
  for (const f of zipfiler(zip)) {
    if (!f.namn.endsWith('.xml')) continue;
    const xml = f.las();
    // Utan omvägen via JSON pekar varje kort text på hela filen den kom ur,
    // och då ligger över 100 MB kvar i minnet.
    const { isin, namn } = JSON.parse(JSON.stringify(tolkaFiHuvud(xml))) as ReturnType<typeof tolkaFiHuvud>;
    if (isin) fonder.push({ isin, namn, fil: f.namn });
    const rader = fiRader(xml);
    // En fond som inte går att tolka ska inte fälla de andra.
    try {
      delar[delFor(f.namn)][f.namn] = JSON.parse(JSON.stringify(tolkaFi(xml, rader))) as Fondinnehav;
    } catch {
      /* Finns kvar i registret, och svarar med ett fel om någon frågar. */
    }
    for (const r of rader) {
      if (r.slag !== 'aktie' || !r.isin) continue;
      const v = JSON.stringify([r.namn, r.land, sektor(r.sektor) ? r.sektor : '']);
      const m = roster.get(r.isin) ?? new Map<string, number>();
      m.set(v, (m.get(v) ?? 0) + 1);
      roster.set(r.isin, m);
    }
  }
  if (fonder.length === 0) throw new Error('Okänt format från Finansinspektionen.');
  // Fondbolagen är oense om namn, land och sektor. Det vanligaste svaret gäller.
  const vanligast = (m: Map<string, number>, i: number) => {
    const n = new Map<string, number>();
    for (const [v, antal] of m) {
      const x = (JSON.parse(v) as string[])[i];
      if (x) n.set(x, (n.get(x) ?? 0) + antal);
    }
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  };
  return {
    register: {
      fonder,
      aktier: Object.fromEntries(
        [...roster].map(([isin, m]) => [isin, [vanligast(m, 0), vanligast(m, 1), vanligast(m, 2)]]),
      ),
    },
    delar,
  };
}
