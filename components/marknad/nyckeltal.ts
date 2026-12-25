import { num, pct } from '@/lib/utils';

const procent = (v: number) => pct(v);
const andel = (d: number) => (v: number) => `${num(v, d)} %`;
const tal = (d: number) => (v: number) => num(v, d);

/** Nyckeltalen i den ordning de visas. Ett tal som saknas får ingen rad. */
export const NYCKELTAL: [string, string, (v: number) => string][] = [
  ['avgift', 'Avgift per år', andel(2)],
  ['pe', 'P/E', (v) => (v < 0 ? 'Förlust' : num(v, 1))],
  ['evebit', 'EV/EBIT', (v) => (v < 0 ? 'Förlust' : num(v, 1))],
  ['pb', 'P/B', tal(1)],
  ['ps', 'P/S', tal(1)],
  ['roe', 'Avkastning på eget kapital', andel(1)],
  ['roce', 'Avkastning på sysselsatt kapital', andel(1)],
  ['bruttomarginal', 'Bruttomarginal', andel(1)],
  ['rorelsemarginal', 'Rörelsemarginal', andel(1)],
  ['marginal', 'Vinstmarginal', andel(1)],
  ['soliditet', 'Soliditet', andel(0)],
  ['skuld', 'Nettoskuld mot EBITDA', tal(1)],
  ['utdelning', 'Direktavkastning', andel(1)],
  ['iar', 'Hittills i år', procent],
  ['ar1', 'Ett år', procent],
  ['ar3', 'Tre år', procent],
  ['ar5', 'Fem år', procent],
  ['ar10', 'Tio år', procent],
  ['svangning', 'Svängning per år', andel(1)],
  ['sharpe', 'Avkastning mot risk (Sharpe)', tal(2)],
  ['beta', 'Rörelse mot börsen (beta)', tal(2)],
  ['blankning', 'Blankat', andel(1)],
  ['borsvarde', 'Börsvärde', (v) => `${num(v / 1000, v < 10_000 ? 1 : 0)} mdkr`],
  ['formogenhet', 'Fondens storlek', (v) => `${num(v / 1000, v < 10_000 ? 1 : 0)} mdkr`],
  ['agare', 'Ägare hos Avanza', tal(0)],
];
