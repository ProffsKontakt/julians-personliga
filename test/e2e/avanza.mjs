/*
 * Låtsas-Avanza: 60 fonder på tre sidor och 30 aktier i en enda sektor. Den
 * första har bäst siffror i allt, sedan fallande. Fond 60 är för ung för en
 * poäng, och Bolag 30 går med förlust.
 */
const DAG = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' });

export function avanza(vag, kropp) {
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
  const start = Number(q.get('offset') ?? 0);
  return rader
    .filter((r) => ['slag', 'grupp', 'isin'].every((k) => !vill(k) || r[k] === vill(k)))
    .filter((r) => (!text || r.namn.toLowerCase().includes(text)) && (!ur || ur.includes(r.id)))
    .filter((r) => q.get('poang') !== 'not.is.null' || r.poang !== null)
    .filter((r) => !q.get('tal->pe') || r.tal.pe > 0)
    .sort((a, b) => {
      const [x, y] = [varde(a, kolumn), varde(b, kolumn)];
      if (x === null || y === null) return (x === null) - (y === null);
      return (riktning === 'asc' ? 1 : -1) * (x < y ? -1 : x > y ? 1 : 0);
    })
    .slice(start, start + Number(q.get('limit') ?? 1000));
}
