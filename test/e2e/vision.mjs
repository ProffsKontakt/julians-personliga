import { zip } from '../zip.mjs';

/*
 * Låtsaskurser för krypto: en fil per dag eller månad, som hos källan. BTC har handlats i tre år,
 * SOL i hundra dagar, och de andra finns inte. Gårdagens fil är alltid publicerad.
 */
const DYGN = 86_400_000;
const START = { BTC: 1100, SOL: 100 };

export function vision(vag) {
  const m = vag.match(/\/(daily|monthly)\/klines\/([A-Z]+)USDT\/(1d|1h)\/[A-Z]+USDT-1[dh]-([\d-]+)\.zip$/);
  const dagar = START[m?.[2]];
  if (!dagar) return null;
  const idag = Math.floor(Date.now() / DYGN) * DYGN;
  const hel = m[1] === 'monthly';
  const fran = Date.parse(hel ? `${m[4]}-01` : m[4]);
  const slut = hel ? new Date(fran).setUTCMonth(new Date(fran).getUTCMonth() + 1) : fran + DYGN;
  if (slut > idag) return null;
  const steg = m[3] === '1d' ? DYGN : DYGN / 24;
  const rader = [];
  for (let t = fran; t < slut; t += steg) {
    const n = (t - (idag - dagar * DYGN)) / DYGN;
    if (n < 0) continue;
    const kurs = (x) => 20_000 + 40 * x + 3000 * Math.sin(x / 15);
    const [o, c] = [kurs(n - 1), kurs(n)];
    rader.push([t * 1000, o, Math.max(o, c) + 200, Math.min(o, c) - 200, c, 500, 0, 9e8, 1, 1, 1, 0].join());
  }
  return rader.length ? zip([['kurser.csv', rader.join('\n'), 8]]) : null;
}
