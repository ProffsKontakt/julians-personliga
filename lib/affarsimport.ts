import { kostnadOkand, STATUS_META } from './foretag.ts';
import { tolkaTal } from './tal.ts';
import type { Deal, DealStatus } from './types';

/**
 * Affärer ur en fil från ett CRM eller ett eget kalkylblad.
 *
 * Inget gissas tyst. Kolumner och statusar föreslås, och användaren ser och
 * ändrar förslaget. En rad som inte går att läsa hoppas över med ett skäl.
 */
export const FALT = {
  kund: { label: 'Kund', ord: ['kund', 'kundnamn', 'företag', 'customer', 'company', 'organization', 'organisation', 'account'] },
  titel: { label: 'Affär', ord: ['affär', 'titel', 'affärsnamn', 'projekt', 'beskrivning', 'deal', 'deal name', 'title', 'opportunity'] },
  status: { label: 'Status', ord: ['status', 'fas', 'steg', 'stage', 'deal stage'] },
  varde: { label: 'Värde', ord: ['värde', 'belopp', 'summa', 'pris', 'ordervärde', 'intäkt', 'value', 'amount'] },
  rorligKostnad: { label: 'Rörlig kostnad', ord: ['rörlig kostnad', 'kostnad', 'inköp', 'cost'] },
  sannolikhet: { label: 'Sannolikhet', ord: ['sannolikhet', 'probability'] },
  oppnad: { label: 'Öppnad', ord: ['öppnad', 'skapad', 'datum', 'startdatum', 'created', 'create date', 'created date'] },
  stangd: { label: 'Stängd', ord: ['stängd', 'avslutad', 'vunnen datum', 'stängningsdatum', 'closed', 'close date', 'closed date'] },
  kalla: { label: 'Källa', ord: ['källa', 'source', 'lead source'] },
  note: { label: 'Notering', ord: ['notering', 'anteckning', 'kommentar', 'note', 'notes'] },
} as const;
export type Falt = keyof typeof FALT;
/** Kolumnens plats i filen. Saknas fältet finns det inte i filen. */
export type Kolumner = Partial<Record<Falt, number>>;

const norm = (s: string) => s.toLowerCase().replace(/[_\s]+/g, ' ').trim();

/** Först exakta träffar, sedan rubriker som börjar med ordet, t.ex. "Värde (kr)". */
export function gissaKolumner(rubriker: string[]): Kolumner {
  const r = rubriker.map(norm);
  const ut: Kolumner = {};
  const tagna = new Set<number>();
  for (const traff of [
    (h: string, o: string) => h === o,
    (h: string, o: string) => h.startsWith(`${o} `) || h.startsWith(`${o}(`),
  ]) {
    for (const f of Object.keys(FALT) as Falt[]) {
      if (ut[f] !== undefined) continue;
      const i = r.findIndex((h, i) => !tagna.has(i) && FALT[f].ord.some((o) => traff(h, o)));
      if (i < 0) continue;
      ut[f] = i;
      tagna.add(i);
    }
  }
  return ut;
}

const STATUSORD: Record<DealStatus, string[]> = {
  lead: ['ny', 'new', 'prospekt', 'kvalificerad', 'qualified'],
  offert: ['offert skickad', 'offererad', 'proposal', 'quote'],
  forhandling: ['förhandlar', 'negotiation'],
  vunnen: ['vunnet', 'såld', 'order', 'won', 'closed won'],
  fakturerad: ['betald', 'invoiced', 'paid'],
  forlorad: ['förlorat', 'avböjd', 'lost', 'closed lost'],
};

export function gissaStatus(text: string): DealStatus | undefined {
  const s = norm(text);
  return (Object.keys(STATUSORD) as DealStatus[]).find(
    (k) => k === s || norm(STATUS_META[k].label) === s || STATUSORD[k].includes(s),
  );
}

/** 1/2/2026 går att läsa på två sätt. Ordningen avgörs av kolumnens övriga datum. */
type Ordning = 'dm' | 'md' | null;
const SNEDSTRECK = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/;

export function datumordning(varden: string[]): Ordning {
  let dm = false;
  let md = false;
  for (const v of varden) {
    const m = datumdel(v).match(SNEDSTRECK);
    if (!m) continue;
    // Punkter skrivs bara dag först.
    if (Number(m[1]) > 12 || v.includes('.')) dm = true;
    else if (Number(m[2]) > 12) md = true;
  }
  return dm === md ? null : dm ? 'dm' : 'md';
}

/** Klockslaget efter datumet spelar ingen roll. */
const datumdel = (s: string) => s.trim().split(/[T\s]/, 1)[0];

export function tolkaDatum(text: string, ordning: Ordning): string | undefined {
  const s = datumdel(text);
  let del = s.match(/^(\d{4})[-/.]?(\d{2})[-/.]?(\d{2})$/)?.slice(1);
  if (!del) {
    const m = s.match(SNEDSTRECK);
    if (!m || (!ordning && m[1] !== m[2])) return undefined;
    del = ordning === 'md' ? [m[3], m[1], m[2]] : [m[3], m[2], m[1]];
  }
  const iso = `${del[0]}-${del[1].padStart(2, '0')}-${del[2].padStart(2, '0')}`;
  const d = new Date(`${iso}T00:00:00Z`);
  // Date rullar 31 februari till mars. Då är datumet fel, inte nästan rätt.
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : undefined;
}

/** "12 500 kr" → 12500. "12,500" kan vara tolv tusen eller tolv och en halv: undefined. */
export function tolkaBelopp(text: string): number | undefined {
  const s = text.replace(/\b(kr|sek)\b\.?|:-/gi, '').trim();
  return /^-?[1-9]\d{0,2}(,\d{3})+$/.test(s) ? undefined : tolkaTal(s);
}

export interface Radfel {
  nr: number;
  text: string;
}
export interface Importutfall {
  affarer: Omit<Deal, 'id' | 'createdAt'>[];
  fel: Radfel[];
  /** Finns redan i bolaget, eller två gånger i filen. */
  dubbletter: number;
  utanKostnad: number;
}

type Rad = { nr: number; celler: string[] };

export function tolkaAffarer(
  rader: Rad[],
  kol: Kolumner,
  /** Filens statustext (som `norm` ger den) → appens status. */
  statusar: Record<string, DealStatus | undefined>,
  val: { companyId: string; inklMoms: boolean; befintliga: Deal[] },
): Importutfall {
  const cell = (r: Rad, f: Falt) => (kol[f] === undefined ? '' : (r.celler[kol[f]] ?? ''));
  const ordning = {
    oppnad: datumordning(rader.map((r) => cell(r, 'oppnad'))),
    stangd: datumordning(rader.map((r) => cell(r, 'stangd'))),
  };
  const nyckel = (d: Pick<Deal, 'kund' | 'titel' | 'oppnad' | 'varde'>) =>
    JSON.stringify([norm(d.kund), norm(d.titel), d.oppnad, d.varde]);
  const sedda = new Set(val.befintliga.map(nyckel));
  const ut: Importutfall = { affarer: [], fel: [], dubbletter: 0, utanKostnad: 0 };

  const belopp = (r: Rad, f: 'varde' | 'rorligKostnad') => {
    const text = cell(r, f);
    const tal = tolkaBelopp(text);
    const namn = FALT[f].label;
    if (tal === undefined) throw `${namn} "${text}" går inte att läsa.`;
    if (tal < 0) throw `${namn} är negativt.`;
    return Math.round((val.inklMoms ? tal / 1.25 : tal) * 100) / 100;
  };
  const datum = (r: Rad, f: 'oppnad' | 'stangd') => {
    const text = cell(r, f);
    if (!text) throw `Datum saknas: ${FALT[f].label}.`;
    const iso = tolkaDatum(text, ordning[f]);
    if (!iso) throw `Datumet "${text}" går inte att läsa säkert. Skriv som 2026-01-31.`;
    return iso;
  };

  for (const r of rader) {
    try {
      const kund = cell(r, 'kund');
      if (!kund) throw 'Kund saknas.';
      const statustext = cell(r, 'status');
      const status = statusar[norm(statustext)];
      if (!status) throw statustext ? `Status "${statustext}" är inte vald.` : 'Status saknas.';
      if (!cell(r, 'varde')) throw 'Värde saknas.';
      const varde = belopp(r, 'varde');
      const harKostnad = cell(r, 'rorligKostnad') !== '';
      const oppnad = datum(r, 'oppnad');
      // På en öppen affär är CRM:ets slutdatum en förhoppning, inte ett datum.
      const stangd = STATUS_META[status].oppen ? undefined : datum(r, 'stangd');
      if (stangd && stangd < oppnad) throw 'Stängd före den öppnades.';
      const chans = cell(r, 'sannolikhet').replace('%', '').trim();
      const sannolikhet = chans ? tolkaTal(chans) : undefined;
      if (chans && !(Number.isInteger(sannolikhet) && sannolikhet! >= 0 && sannolikhet! <= 100)) {
        throw `Sannolikheten "${chans}" ska vara ett heltal mellan 0 och 100.`;
      }
      const affar = {
        companyId: val.companyId,
        kund,
        titel: cell(r, 'titel') || 'Utan namn',
        status,
        varde,
        rorligKostnad: harKostnad ? belopp(r, 'rorligKostnad') : 0,
        sannolikhet,
        oppnad,
        stangd,
        kalla: cell(r, 'kalla') || undefined,
        note: cell(r, 'note') || undefined,
        ursprung: 'manuell' as const,
      };
      if (sedda.has(nyckel(affar))) {
        ut.dubbletter++;
        continue;
      }
      sedda.add(nyckel(affar));
      if (!harKostnad) ut.utanKostnad++;
      ut.affarer.push(affar);
    } catch (e) {
      if (typeof e !== 'string') throw e;
      ut.fel.push({ nr: r.nr, text: e });
    }
  }
  return ut;
}

/** De olika statustexterna i filen, i den ordning de dyker upp. */
export function statustexter(rader: Rad[], kol: Kolumner): { nyckel: string; text: string }[] {
  if (kol.status === undefined) return [];
  const ut = new Map<string, string>();
  for (const r of rader) {
    const t = r.celler[kol.status] ?? '';
    if (t && !ut.has(norm(t))) ut.set(norm(t), t);
  }
  return [...ut].map(([nyckel, text]) => ({ nyckel, text }));
}

/** Samma rubriker som importen känner igen, så att filen går att läsa in igen. */
export function affarstabell(deals: Deal[]): (string | number | undefined)[][] {
  const falt = Object.keys(FALT) as Falt[];
  return [
    falt.map((f) => FALT[f].label),
    ...deals.map((d) =>
      falt.map((f) => {
        if (f === 'status') return STATUS_META[d.status].label;
        return f === 'rorligKostnad' && kostnadOkand(d) ? undefined : d[f];
      }),
    ),
  ];
}
