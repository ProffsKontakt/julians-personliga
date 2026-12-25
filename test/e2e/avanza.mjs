/*
 * Låtsas-Avanza: 60 fonder på tre sidor och 30 aktier i en enda sektor. Den
 * första har bäst siffror i allt, sedan fallande. Fond 60 är för ung för en
 * poäng, och Bolag 30 går med förlust.
 */
const DAG = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' });

export function avanza(vag, kropp, sok) {
  if (vag === '/fund-guide/list') {
    const alla = Array.from({ length: 60 }, (_, i) => ({
      orderbookId: String(1000 + i), name: i === 0 ? 'Global Indexfond' : `Fond ${i + 1}`,
      isin: i === 0 ? 'SE0011527613' : `SE000000${1000 + i}`, category: 'Global', currencyCode: 'SEK',
      nav: 100 + i, navDate: `${DAG}T00:00:00`, totalFee: 0.1 + i / 50, sharpeRatio: 2 - i / 50, capital: 5e9,
      developmentOneYear: 20 - i / 5, developmentThreeYears: i === 59 ? null : 60 - i / 2, developmentFiveYears: 90 - i,
      nrOfOwners: 1000 - i, buyable: true,
    }));
    return { totalNoFunds: 60, fundListViews: alla.slice(kropp.startIndex, kropp.startIndex + 20) };
  }
  if (vag === '/market-stock-filter/sectors/all') return [{ sector: { sectorId: 29, sectorName: 'Industri' } }];
  if (vag === '/market-stock-filter/stocks') {
    if (kropp.filter.countryCodes[0] !== 'SE') return { stocks: [] };
    return {
      stocks: Array.from({ length: 30 }, (_, i) => ({
        orderbookId: String(5000 + i), companyId: String(i), name: `Bolag ${i + 1}`, countryCode: 'SE', currency: i === 1 ? 'USD' : 'SEK',
        lastPrice: 50 + i, lastPriceUpdated: Date.now(), priceEarningsRatio: i === 29 ? -5 : 10 + i, evEbitRatio: 8 + i,
        returnOnCapitalEmployed: 0.4 - i / 100, oneYearChangePercent: 0.5 - i / 50, oneMonthChangePercent: 0.01,
        volatility: 0.2 + i / 100, marketCapitalization: 50_000 - i, numberOfOwners: 500,
      })),
    };
  }
  return pappret(vag, kropp, sok);
}

/*
 * Sidan om ett enda papper. Bolag 1 (5000) har allt, Bolag 2 (5001) handlas i
 * dollar och saknar detaljer, och den börshandlade fonden heter Testfonden.
 */
const dagar = (n) => Date.now() - n * 86_400_000;
const iso = (n) => new Date(dagar(n)).toISOString().slice(0, 10);
function pappret(vag, kropp, sok) {
  if (vag === '/search/filtered-search') {
    const q = kropp.query.toLowerCase();
    const alla = [
      ...Array.from({ length: 30 }, (_, i) => ['STOCK', `Bolag ${i + 1} (BOL${i + 1})`, 5000 + i, i === 1 ? 'USD' : 'SEK']),
      ['EXCHANGE_TRADED_FUND', 'Testfonden (TEST)', 7000, 'SEK'],
      ['FUND', 'Global Indexfond', 1000, 'SEK'],
    ];
    return {
      hits: alla
        .filter(([, namn]) => namn.toLowerCase().includes(q))
        .slice(0, 10)
        .map(([type, title, id, currency]) => ({ type, title, orderBookId: String(id), price: { currency } })),
    };
  }
  const [, nr] = vag.match(/\/(\d+)(?:\/|$)/) ?? [];
  const i = Number(nr) - 5000;
  const quote = { last: 50 + i, changePercent: 1.25, timeOfLast: Date.now() };
  if (/^\/stock-guide\/\d+$/.test(vag)) {
    return {
      orderbookId: nr, name: `Bolag ${i + 1}`, isin: `SE000000${nr}`,
      listing: { currency: i === 1 ? 'USD' : 'SEK', marketPlaceName: 'Stockholmsbörsen' },
    };
  }
  if (/^\/stock-guide\/\d+\/quote$/.test(vag)) return quote;
  if (vag === '/stock-guide/5000/details') {
    return {
      company: { description: 'Bolaget gör skruvar.', ceo: 'Vd Ett', chairman: 'Ordförande Ett' },
      sectors: [{ sectorName: 'Verkstad' }],
      keyIndicators: { priceEarningsRatio: 10, evEbitRatio: 8, returnOnEquity: 0.2, grossMargin: 0.4, marketCapital: { value: 5e10, currency: 'SEK' } },
      companyEvents: [{ date: iso(-20), type: 'INTERIM_REPORT', isConfirmed: true }, { date: iso(20), type: 'GENERAL_MEETING' }],
      companyOwners: { owners: [{ name: 'Ägare Ett', percentOfCapital: 12, percentOfVotes: 30 }] },
      dividends: {
        events: [],
        pastEvents: [0, 1, 2, 3].map((ar) => ({ exDate: `${2026 - ar}-05-01`, amount: 4 - ar / 2, currencyCode: 'SEK' })),
      },
      companyReports: ['Q3', 'Q2', 'Q1'].map((reportPeriod) => ({
        companyReportSummary: {
          reportPeriodAndYear: { reportPeriod, financialYear: 2026 },
          summary: `Omsättningen ökade i ${reportPeriod}<sup>1</sup>.`, highlights: ['Marginalen steg till 14 %<sup>2</sup>.'],
        },
      })),
    };
  }
  if (vag === '/market-insider-transactions/transactions/5000') {
    const affar = (d, transactionType, totalValue, extra) => ({
      transactionDate: iso(d), transactionType, totalValue, currency: 'SEK', marketTransaction: true, equityProgram: false,
      insiderName: 'Person Ett', insiderPosition: 'Vd', ...extra,
    });
    return {
      transactions: [
        affar(5, 'Köp', 2e6), affar(40, 'Sälj', -5e5), affar(9, 'Tilldelning', 9e6), affar(10, 'Köp', 7e6, { equityProgram: true }),
        affar(500, 'Köp', 8e6),
      ],
    };
  }
  if (vag === '/stock-guide/news/5000') {
    return [
      { timePublished: `${iso(2)}T10:00:00`, headline: 'Bolag 1 vinner stor order', newsSource: 'Byrån', fullArticleLink: 'https://example.com/n' },
      { timePublished: `${iso(3)}T10:00:00`, headline: 'OMXS30 STEG', newsSource: 'Byrån', fullArticleLink: 'https://example.com/o' },
    ];
  }
  if (vag === '/market-etf/7000') {
    return {
      orderbookId: '7000', name: 'Testfonden', isin: 'SE0000007000', listing: { currency: 'SEK', marketPlaceName: 'Stockholmsbörsen' },
      quote, historicalClosingPrices: { oneYear: 1535 }, keyIndicators: { leverage: 2, direction: 'Lång', numberOfOwners: 10 },
    };
  }
  if (vag === '/market-etf/7000/details') {
    return {
      fee: { totalPercentageFee: 0.6 }, description: 'Dubbel hävstång.', portfolioDate: iso(30),
      fundExposures: [{ orderbookId: '5000', name: 'Bolag 1', exposure: 0.12, instrumentType: 'STOCK' }],
      sectorExposures: { exposures: [{ sector: 'INDUSTRY', weight: 80 }] }, countryExposures: { exposures: [{ countryName: 'Sverige', weight: 100 }] },
    };
  }
  if (/^\/fund-guide\/guide\/\d+$/.test(vag)) {
    return {
      name: 'Global Indexfond', isin: 'SE0011527613', nav: 100, navDate: `${DAG}T00:00:00`, currency: 'SEK', productFee: 0, indexFund: true,
      developmentOneYear: 20, holdingChartData: [{ name: 'Bolag 1', y: 5, orderbookId: '5000' }], countryChartData: [{ name: 'USA', y: 70 }],
      sectorChartData: [{ name: 'Teknik', y: 30 }], portfolioDate: iso(30), adminCompany: { name: 'Fondbolaget' },
    };
  }
  if (vag.startsWith('/fund-guide/chart/')) return { dataSerie: Array.from({ length: 50 }, (_, d) => ({ x: dagar(350 - d * 7), y: d / 5 })) };
  if (vag.startsWith('/price-chart/stock/')) {
    // Grafen ber om en upplösning och får dagar som svänger kring en stigande linje.
    const n = sok?.get('resolution') ? 700 : 50;
    const steg = n === 700 ? 1 : 7;
    return {
      ohlc: Array.from({ length: n }, (_, d) => {
        const kurs = (x) => 40 + x / (n / 10) + (n === 700 ? 4 * Math.sin(x / 9) : 0);
        const [open, close] = [kurs(d - 1), kurs(d)];
        return { timestamp: dagar((n - d) * steg), open, close, high: Math.max(open, close) + 0.1, low: Math.min(open, close) - 0.1, totalVolumeTraded: 1000 + (d % 7) * 300 };
      }),
    };
  }
  return null;
}

/** Ett tips från i somras. Bolag 1 står nu i 50 och indexfonden i 100. */
export const gammaltTips = () => ({
  id: crypto.randomUUID(), omgang: 'o', skapad: '2026-06-01T10:00:00Z', papper: '5000', slag: 'aktie', namn: 'Bolag 1',
  isin: null, grupp: 'Industri', valuta: 'SEK', poang: 90, kurs: 40, kursdag: '2026-06-01', vaxelkurs: 1,
  index_kurs: 80, status: 'kopt', status_dag: '2026-06-02',
  innehall: {
    overtygelse: 'medel', tes: 'Billig mot vinsten.', skal: ['P/E 10'], roll: 'Mer Sverige.', risker: ['Konjunkturen.'],
    andrar: 'Vinsten faller.', sa: 'I två delar.', andel: 4, kallor: [1],
    kallista: [{ titel: 'En källa', url: 'https://example.com/a' }],
    omgang: { sammanfattning: 'Portföljen behöver mer industri.', avstod: [{ namn: 'Fond 9', varfor: 'Dyr.' }], avkortad: false },
  },
});

/** PostgREST-frågorna mot `marknad`: urval, sökning, ordning och sida. */
export function fragaMarknad(rader, q) {
  const varde = (r, k) => (k.startsWith('tal->') ? r.tal[k.slice(5)] : r[k]) ?? null;
  const vill = (k) => q.get(k)?.replace(/^eq\./, '');
  const [kolumn, riktning] = (q.get('order') ?? 'id.asc').split(',')[0].split('.');
  const text = q.get('namn')?.replace(/^ilike\.%|%$/g, '').toLowerCase();
  const ur = q.get('id')?.match(/^in\.\((.*)\)$/)?.[1].split(',');
  const valutor = q.get('valuta')?.match(/^in\.\((.*)\)$/)?.[1].split(',');
  const start = Number(q.get('offset') ?? 0);
  return rader
    .filter((r) => !valutor || valutor.includes(r.valuta))
    .filter((r) => ['slag', 'grupp', 'isin'].every((k) => !vill(k) || r[k] === vill(k)))
    .filter((r) => (!text || r.namn.toLowerCase().includes(text)) && (!ur || ur.includes(r.id)))
    .filter((r) => q.get('poang') !== 'not.is.null' || r.poang !== null)
    .filter((r) =>
      [...q].every(([k, v]) => {
        const [, jamfor, grans] = (k.startsWith('tal->') && v.match(/^(gte?|lte)\.(.+)$/)) || [];
        if (!jamfor) return true;
        const x = varde(r, k);
        return x !== null && (jamfor === 'gt' ? x > Number(grans) : jamfor === 'gte' ? x >= Number(grans) : x <= Number(grans));
      }),
    )
    .sort((a, b) => {
      const [x, y] = [varde(a, kolumn), varde(b, kolumn)];
      if (x === null || y === null) return (x === null) - (y === null);
      return (riktning === 'asc' ? 1 : -1) * (x < y ? -1 : x > y ? 1 : 0);
    })
    .slice(start, start + Number(q.get('limit') ?? 1000));
}
