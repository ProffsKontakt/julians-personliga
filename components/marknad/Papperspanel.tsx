'use client';

import Link from 'next/link';
import { BarList } from '@/components/charts';
import Sidopanel from '@/components/Sidopanel';
import { Inset } from '@/components/ui';
import { DELNAMN, VIKTER, type Papper } from '@/lib/marknad/papper';
import { num } from '@/lib/utils';
import { NYCKELTAL } from './nyckeltal';
import { Rubrik } from './Omvarldsvy';

export const avanza = (p: { id: string; slag: string }) =>
  p.slag === 'fond'
    ? `https://www.avanza.se/fonder/om-fonden.html/${p.id}`
    : p.slag === 'etf'
      ? `https://www.avanza.se/borshandlade-produkter/etf-torg/om-fonden.html/${p.id}`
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

          <Link href={`/kapital/analys/${p.slag}/${p.id}`} className="btn-tron tryck block rounded-full py-3 text-center text-[15px] font-medium">
            Analysera och fråga
          </Link>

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
