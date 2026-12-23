'use client';

import { Block } from 'konsta/react';
import { useMemo, useState } from 'react';
import { BarList } from '@/components/charts';
import Periodval from '@/components/foretag/Periodval';
import { useForetag } from '@/components/foretag/Ram';
import Saljarkort from '@/components/foretag/Saljarkort';
import { Chip, GlassCard, Row, RuleHeading } from '@/components/ui';
import {
  avgjordaI,
  batterimarken,
  HUVUDPRODUKTER,
  jamfor,
  perGrupp,
  PRODUKT_META,
  saldesMed,
  type Grupp,
} from '@/lib/saljanalys';
import { kr } from '@/lib/utils';

const procent = (del: number, av: number) => (av > 0 ? `${Math.round((del / av) * 100)} %` : '–');

/** Vad som säljs, tillsammans med vad, och av vem. */
export default function AnalysPage() {
  const { deals, manad, manader, vald, setVald } = useForetag();
  const period = vald ?? '3m';
  const [produkt, setProdukt] = useState<(typeof HUVUDPRODUKTER)[number]>('batteri');
  const [saljare, setSaljare] = useState<string | null>(null);

  const urval = useMemo(() => avgjordaI(deals, period, manad), [deals, period, manad]);
  const mix = useMemo(() => saldesMed(urval, produkt), [urval, produkt]);
  const marken = useMemo(() => batterimarken(urval), [urval]);
  const saljarna = useMemo(() => perGrupp(urval, (d) => d.saljare), [urval]);
  const kallor = useMemo(() => perGrupp(urval, (d) => d.kalla), [urval]);
  const jamforelse = useMemo(() => (saljare ? jamfor(urval, saljare) : undefined), [urval, saljare]);
  const batterier = marken.reduce((a, m) => a + m.antalVunna, 0);

  return (
    <>
      <Block className="!mt-0 !mb-0 !px-4 lg:!px-0">
        <Periodval value={period} onChange={setVald} manader={manader} ovriga={['3m', 'alla']} />

        <div role="group" aria-label="Produkt" className="flex flex-wrap gap-1.5">
          {HUVUDPRODUKTER.map((p) => (
            <button key={p} type="button" aria-pressed={p === produkt} onClick={() => setProdukt(p)}>
              <Chip color={p === produkt ? 'var(--accent)' : 'var(--ink-3)'}>{PRODUKT_META[p]}</Chip>
            </button>
          ))}
        </div>

        <RuleHeading>Såldes tillsammans med</RuleHeading>
        <GlassCard>
          {mix.kanda === 0 ? (
            <Tomt>
              {mix.okanda > 0
                ? 'Vad affärerna innehåller är inte hämtat än. Det kommer med nästa hämtning från hubben.'
                : 'Inga vunna affärer i perioden.'}
            </Tomt>
          ) : (
            <>
              <p className="text-[15px] text-white">
                <span className="tnum text-[30px] font-semibold">{mix.bas}</span> affärer med{' '}
                {PRODUKT_META[produkt].toLowerCase()}
              </p>
              <p className="mb-4 text-[13px] text-[var(--ink-3)]">
                {procent(mix.bas, mix.kanda)} av {mix.kanda} vunna affärer
              </p>
              {mix.bas > 0 && (
                <BarList
                  max={mix.bas}
                  data={[
                    ...mix.med.map((m) => ({
                      label: PRODUKT_META[m.produkt],
                      value: m.antal,
                      formatted: procent(m.antal, mix.bas),
                      meta: `${m.antal} av ${mix.bas}`,
                    })),
                    {
                      label: `Bara ${PRODUKT_META[produkt].toLowerCase()}`,
                      value: mix.ensam,
                      formatted: procent(mix.ensam, mix.bas),
                      meta: `${mix.ensam} av ${mix.bas}`,
                    },
                  ]}
                />
              )}
              {mix.okanda > 0 && (
                <Not>
                  {mix.okanda} vunna affärer har okänt innehåll och räknas inte med. En affär kan ha
                  flera produkter, så andelarna blir mer än 100 % tillsammans.
                </Not>
              )}
            </>
          )}
        </GlassCard>

        <RuleHeading>Batterimärken</RuleHeading>
        <GlassCard>
          <BarList
            emptyLabel="Inga batteriaffärer med känt märke i perioden"
            data={marken.map((m) => ({
              label: m.namn,
              value: m.antalVunna,
              formatted: `${m.antalVunna} st`,
              meta: `${procent(m.antalVunna, batterier)} · TG ${m.tg !== undefined ? `${m.tg.toFixed(0)} %` : '–'}`,
            }))}
          />
        </GlassCard>

        <RuleHeading>Säljare</RuleHeading>
        <Grupper
          grupper={saljarna}
          onValj={setSaljare}
          tom={urval.length === 0 ? 'Inga avgjorda affärer i perioden.' : 'Säljaren är okänd. Den kommer med nästa hämtning från hubben.'}
        />
        <Not>
          TB är summan av täckningsbidraget på vunna affärer. Vinstfrekvensen räknas på affärer med ett
          värde, av dem som avgjorts i perioden.
        </Not>

        <RuleHeading>Leadkällor</RuleHeading>
        <Grupper grupper={kallor} tom={urval.length === 0 ? 'Inga avgjorda affärer i perioden.' : 'Ingen leadkälla är känd i perioden.'} />
      </Block>

      <Saljarkort jamforelse={jamforelse} onClose={() => setSaljare(null)} />
    </>
  );
}

function Grupper({
  grupper,
  onValj,
  tom,
}: {
  grupper: Grupp[];
  onValj?: (namn: string) => void;
  tom: string;
}) {
  if (grupper.length === 0) {
    return (
      <GlassCard>
        <Tomt>{tom}</Tomt>
      </GlassCard>
    );
  }
  return (
    <GlassCard className="!p-0 overflow-hidden">
      <ul className="divide-y divide-[var(--hair)]">
        {grupper.map((g) => (
          <li key={g.namn}>
            <Row
              onClick={onValj && (() => onValj(g.namn))}
              label={g.namn}
              sub={[
                `${g.antalVunna} vunna av ${g.antalVunna + g.antalForlorade}`,
                g.vinstfrekvens !== undefined && `${g.vinstfrekvens.toFixed(0)} %`,
                g.snittaffar !== undefined && `snitt ${kr(g.snittaffar)}`,
                g.tg !== undefined && `TG ${g.tg.toFixed(0)} %`,
              ]
                .filter(Boolean)
                .join(' · ')}
              value={`TB ${kr(g.tb)}`}
            />
          </li>
        ))}
      </ul>
    </GlassCard>
  );
}

const Tomt = ({ children }: { children: React.ReactNode }) => (
  <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">{children}</p>
);
const Not = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-3 px-1 text-[12px] leading-relaxed text-[var(--ink-3)]">{children}</p>
);
