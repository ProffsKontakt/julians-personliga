'use client';

import { BarList } from '@/components/charts';
import Sidopanel from '@/components/Sidopanel';
import { Inset } from '@/components/ui';
import { DELNAMN, VIKTER, type Papper } from '@/lib/marknad/papper';
import { num, pct } from '@/lib/utils';
import { Rubrik } from './Omvarldsvy';

const procent = (v: number) => pct(v);
const andel = (d: number) => (v: number) => `${num(v, d)} %`;
const tal = (d: number) => (v: number) => num(v, d);

/** Nyckeltalen i den ordning de visas. Ett tal som saknas får ingen rad. */
const NYCKELTAL: [string, string, (v: number) => string][] = [
  ['avgift', 'Avgift per år', andel(2)],
  ['pe', 'P/E', (v) => (v < 0 ? 'Förlust' : num(v, 1))],
  ['evebit', 'EV/EBIT', (v) => (v < 0 ? 'Förlust' : num(v, 1))],
  ['pb', 'P/B', tal(1)],
  ['roe', 'Avkastning på eget kapital', andel(1)],
  ['roce', 'Avkastning på sysselsatt kapital', andel(1)],
  ['marginal', 'Vinstmarginal', andel(1)],
  ['skuld', 'Nettoskuld mot EBITDA', tal(1)],
  ['utdelning', 'Direktavkastning', andel(1)],
  ['iar', 'Hittills i år', procent],
  ['ar1', 'Ett år', procent],
  ['ar3', 'Tre år', procent],
  ['ar5', 'Fem år', procent],
  ['ar10', 'Tio år', procent],
  ['svangning', 'Svängning per år', andel(1)],
  ['sharpe', 'Avkastning mot risk (Sharpe)', tal(2)],
  ['blankning', 'Blankat', andel(1)],
  ['borsvarde', 'Börsvärde', (v) => `${num(v / 1000, v < 10_000 ? 1 : 0)} mdkr`],
  ['formogenhet', 'Fondens storlek', (v) => `${num(v / 1000, v < 10_000 ? 1 : 0)} mdkr`],
  ['agare', 'Ägare hos Avanza', tal(0)],
];

export const avanza = (p: Pick<Papper, 'id' | 'slag'>) =>
  p.slag === 'fond'
    ? `https://www.avanza.se/fonder/om-fonden.html/${p.id}`
    : `https://www.avanza.se/aktier/om-aktien.html/${p.id}`;

export default function Papperspanel({
  papper: p,
  opened,
  ager,
  onClose,
}: {
  papper: Papper | null;
  opened: boolean;
  ager: boolean;
  onClose: () => void;
}) {
  return (
    <Sidopanel opened={opened} onClose={onClose} etikett={p?.namn ?? ''}>
      {p && (
        <div className="space-y-5">
          <header>
            <h2 className="text-[24px] leading-tight font-bold text-white">{p.namn}</h2>
            <p className="mt-1 text-[14px] text-[var(--ink-2)]">
              {[p.grupp, p.land, ager && 'du äger den'].filter(Boolean).join(' · ')}
            </p>
            <p className="tnum mt-1 text-[14px] text-[var(--ink-2)]">
              {num(p.kurs, 2)} {p.valuta}, {p.kursdag}
              {p.rapport && ` · rapport ${p.rapport}`}
            </p>
          </header>

          <section className="space-y-4">
            <Rubrik>{p.poang === null ? 'Ingen poäng' : `${p.poang} av 100 poäng`}</Rubrik>
            {p.poang === null ? (
              <p className="text-[14px] leading-relaxed text-white/75">
                {p.slag === 'fond'
                  ? 'Fonden är yngre än tre år, för liten, eller saknar siffror. Då går den inte att jämföra.'
                  : 'Bolaget är för litet eller saknar siffror. Då går det inte att jämföra.'}
              </p>
            ) : (
              <>
                <BarList
                  max={100}
                  data={Object.keys(VIKTER[p.slag]).map((d) => ({
                    label: DELNAMN[d],
                    value: p.delar[d],
                    meta: `väger ${VIKTER[p.slag][d]} %`,
                  }))}
                />
                <p className="text-[13px] leading-relaxed text-[var(--ink-3)]">
                  Varje stapel är platsen bland {p.slag === 'fond' ? 'fonder' : 'bolag'} av samma slag: 100 är bäst.
                  Poängen sållar. Den säger inte vad kursen gör härnäst.
                </p>
              </>
            )}
          </section>

          <section className="space-y-3">
            <Rubrik>Siffrorna</Rubrik>
            <Inset className="overflow-hidden">
              <dl className="divide-y divide-[var(--hair)]">
                {NYCKELTAL.filter(([k]) => p.tal[k] !== undefined).map(([k, namn, visa]) => (
                  <div key={k} className="flex items-baseline justify-between gap-4 px-3.5 py-2.5">
                    <dt className="text-[14px] text-[var(--ink-2)]">{namn}</dt>
                    <dd className="tnum shrink-0 text-[14px] font-medium text-white">{visa(p.tal[k])}</dd>
                  </div>
                ))}
              </dl>
            </Inset>
            {p.slag === 'aktie' && (
              <p className="text-[13px] text-[var(--ink-3)]">Kursutvecklingen är utan utdelningar.</p>
            )}
          </section>

          <a
            href={avanza(p)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block py-2 text-[15px] font-medium text-[var(--accent)]"
          >
            Öppna hos Avanza
          </a>
        </div>
      )}
    </Sidopanel>
  );
}
