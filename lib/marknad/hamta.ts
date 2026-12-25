import 'server-only';
import { ettPerBolag, satPoang, tolkaAktier, tolkaFonder, type Papper } from './papper';

/**
 * Hämtar alla fonder och de största aktierna från Avanzas öppna webbsidor.
 * Samma förbehåll som i lib/avanza.ts: inget utlovat API, så tolkarna kastar.
 *
 * Det här är drygt hundra anrop. De görs högst en gång om dygnet och några i
 * taget, och aldrig utan att en inloggad användare utlöst det.
 */
const AVANZA = process.env.AVANZA_URL ?? 'https://www.avanza.se/_api';
const SAMTIDIGT = 5;
const FONDER_PER_SIDA = 20;

/** Valutor som Riksbankens kurser täcker, så att varje tips går att följa i kronor. */
const LANDER = [
  { koder: ['SE'], per: 200 },
  { koder: ['US'], per: 100 },
  { koder: ['NO', 'DK', 'FI'], per: 60 },
  { koder: ['DE', 'FR', 'NL'], per: 60 },
];

async function json(vag: string, kropp?: object): Promise<unknown> {
  const res = await fetch(AVANZA + vag, {
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
    ...(kropp && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(kropp),
    }),
  });
  if (!res.ok) throw new Error(`Avanza svarade ${res.status} på ${vag.split('?')[0]}.`);
  return res.json();
}

/** Några i taget. Ett fel avbryter allt: en halv lista ska inte se hel ut. */
export async function iTur<T, U>(lista: T[], jobb: (v: T) => Promise<U>, samtidigt = SAMTIDIGT): Promise<U[]> {
  const ut: U[] = new Array(lista.length);
  let nasta = 0;
  await Promise.all(
    Array.from({ length: Math.min(samtidigt, lista.length) }, async () => {
      while (nasta < lista.length) {
        const i = nasta++;
        ut[i] = await jobb(lista[i]);
      }
    }),
  );
  return ut;
}

export async function hamtaFonder(): Promise<Papper[]> {
  const sida = async (fran: number) =>
    tolkaFonder(
      await json('/fund-guide/list', {
        startIndex: fran,
        indexFund: false,
        lowCo2: false,
        regionFilter: [],
        countryFilter: [],
        alignmentFilter: [],
        industryFilter: [],
        fundTypeFilter: [],
        interestTypeFilter: [],
        sortField: 'name',
        sortDirection: 'ASCENDING',
        name: '',
        recommendedHoldingPeriodFilter: [],
        companyFilter: [],
        productInvolvementsFilter: [],
        ratingFilter: [],
        sustainabilityProfile: false,
      }),
    );
  const forsta = await sida(0);
  const resten = Array.from(
    { length: Math.max(Math.ceil(Math.min(forsta.totalt, 4_000) / FONDER_PER_SIDA) - 1, 0) },
    (_, i) => (i + 1) * FONDER_PER_SIDA,
  );
  const alla = [forsta, ...(await iTur(resten, sida))].flatMap((s) => s.fonder);
  return satPoang([...new Map(alla.map((f) => [f.id, f])).values()]);
}

export async function hamtaAktier(): Promise<Papper[]> {
  const svar = (await json('/market-stock-filter/sectors/all')) as { sector?: { sectorId?: unknown; sectorName?: unknown } }[];
  if (!Array.isArray(svar) || svar.length === 0) throw new Error('Okänt format på sektorlistan.');
  const fragor = svar.flatMap(({ sector }) => LANDER.map((l) => ({ ...l, sektor: sector })));
  const alla = await iTur(fragor, async ({ koder, per, sektor }) =>
    tolkaAktier(
      await json('/market-stock-filter/stocks', {
        filter: { countryCodes: koder, sectors: [String(sektor?.sectorId)] },
        offset: 0,
        limit: per,
        sortBy: { field: 'marketCapitalization', order: 'desc' },
      }),
      String(sektor?.sectorName),
    ),
  );
  return satPoang(ettPerBolag(alla.flat()));
}

/* Det som gäller ett enda bolag, till köptipsen ------------------------- */

interface Insynsaffar {
  transactionDate?: string;
  transactionType?: string;
  totalValue?: number;
  currency?: string;
  marketTransaction?: boolean;
  equityProgram?: boolean;
  insiderPosition?: string;
}

/** Rubriker om bolaget sedan `fran`. Börsens dagliga sammandrag nämner bolaget men handlar inte om det. */
export async function rubriker(id: string, fran: string, hogst: number): Promise<string[]> {
  const nyheter = await json(`/stock-guide/news/${id}`);
  if (!Array.isArray(nyheter)) return [];
  return nyheter
    .filter((n) => typeof n?.headline === 'string' && String(n.timePublished).slice(0, 10) >= fran)
    .filter((n) => !/OMXS|VINX|\(OMS\)|INDEXEN|S&P 500|DOW JONES|MEST BLANKADE/i.test(n.headline))
    .slice(0, hogst)
    .map((n) => `${String(n.timePublished).slice(0, 10)} ${n.headline.replace(/\s+/g, ' ').trim().slice(0, 160)}`);
}

/** Insynsaffärer, senaste rapporten och rubriker, som text. Det som inte svarar utelämnas. */
export async function bolagsfakta(id: string, fran: string): Promise<string> {
  const prova = (vag: string) => json(vag).catch(() => null);
  const [insyn, detaljer, nyheter] = await Promise.all([
    prova(`/market-insider-transactions/transactions/${id}`),
    prova(`/stock-guide/${id}/details`),
    rubriker(id, fran, 5).catch((): string[] => []),
  ]);
  const rader: string[] = [];

  const affarer = (insyn as { transactions?: Insynsaffar[] } | null)?.transactions;
  if (Array.isArray(affarer)) {
    // Bara köp och försäljningar på börsen. Tilldelningar i program säger ingenting.
    const nya = affarer.filter(
      (a) => a.marketTransaction && !a.equityProgram && (a.transactionDate ?? '') >= fran && typeof a.totalValue === 'number',
    );
    const summa = (typ: RegExp) => nya.filter((a) => typ.test(a.transactionType ?? '')).reduce((s, a) => s + Math.abs(a.totalValue!), 0);
    rader.push(
      nya.length === 0
        ? `Insyn sedan ${fran}: inga affärer på börsen`
        : `Insyn sedan ${fran}: köp ${miljoner(summa(/^köp/i))}, sälj ${miljoner(summa(/^(sälj|avyttring|försäljning)/i))} ${nya[0].currency ?? ''}, ${nya.length} affärer`,
    );
  }

  const rapport = (detaljer as { companyReports?: { companyReportSummary?: Record<string, unknown> }[] } | null)
    ?.companyReports?.[0]?.companyReportSummary;
  if (rapport && typeof rapport.summary === 'string') {
    const period = rapport.reportPeriodAndYear as { reportPeriod?: string; financialYear?: number } | undefined;
    rader.push(`Senaste rapporten ${period?.reportPeriod ?? ''} ${period?.financialYear ?? ''}: ${rapport.summary.replace(/<sup>.*?<\/sup>|<[^>]+>/g, '').slice(0, 700)}`);
  }

  if (nyheter.length) rader.push(`Rubriker: ${nyheter.join(' | ')}`);
  return rader.join('\n  ');
}

const miljoner = (v: number) => `${(v / 1e6).toLocaleString('sv-SE', { maximumFractionDigits: 1 })} miljoner`;
