'use client';

import { Block, Button } from 'konsta/react';
import { useSearchParams } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import { ColumnChart } from '@/components/charts';
import Kundkort from '@/components/foretag/Kundkort';
import Periodval from '@/components/foretag/Periodval';
import { useForetag } from '@/components/foretag/Ram';
import { RaderaKnapp } from '@/components/sparning';
import { Chip, GlassCard, Row, RuleHeading } from '@/components/ui';
import { affarstabell } from '@/lib/affarsimport';
import { isWon, tb, tg } from '@/lib/analytics';
import { arManad } from '@/lib/fastakostnader';
import { kostnadOkand, STATUS_META } from '@/lib/foretag';
import { laddaNer } from '@/lib/laddaner';
import { vunnaPerManad } from '@/lib/saljanalys';
import { useStore } from '@/lib/store';
import { tillCsv } from '@/lib/tabell';
import type { Deal } from '@/lib/types';
import { kr, monthLabel, monthLongLabel, today } from '@/lib/utils';

const FAKTURAFILTER = [
  ['alla', 'Alla'],
  ['vunnen', 'Ej fakturerade'],
  ['fakturerad', 'Fakturerade'],
] as const;

/** Vunna affärer, månad för månad. Det som inte är vunnet syns i pipelinen på Översikt. */
export default function AffarerPage() {
  const { removeDeal } = useStore();
  const { visade: deals, manad: nu, manader, vald, setVald, oppnaAffar, importera } = useForetag();
  const [filter, setFilter] = useState<(typeof FAKTURAFILTER)[number][0]>('alla');
  const period = vald && arManad(vald) ? vald : 'alla';

  const antal = useMemo(() => vunnaPerManad(deals, nu), [deals, nu]);
  const valdStapel = antal.findIndex((m) => m.manad === period);
  const vunna = useMemo(
    () =>
      deals.filter(
        (d) =>
          isWon(d) &&
          (filter === 'alla' || d.status === filter) &&
          (period === 'alla' || d.stangd?.startsWith(period)),
      ),
    [deals, filter, period],
  );
  const perManad = useMemo(() => {
    const map = new Map<string, Deal[]>();
    const senastForst = [...vunna].sort((a, b) => (b.stangd ?? '').localeCompare(a.stangd ?? ''));
    for (const d of senastForst) {
      const m = (d.stangd ?? '').slice(0, 7);
      const lista = map.get(m);
      if (lista) lista.push(d);
      else map.set(m, [d]);
    }
    return [...map.entries()];
  }, [vunna]);
  // Utan det här skulle en offert man lagt in själv inte gå att hitta igen.
  const egnaOvriga = filter === 'alla' && period === 'alla' ? deals.filter((d) => !isWon(d)) : [];

  // Kortet ligger i adressen, så att bakåt stänger det och en omladdning behåller det.
  const oppnad = useSearchParams().get('affar');
  const oppnadHar = useRef(false);
  const visa = (d: Deal) => {
    oppnadHar.current = true;
    history.pushState(null, '', `/foretag/affarer?affar=${d.id}`);
  };
  const stang = () => {
    if (oppnadHar.current) history.back();
    else history.replaceState(null, '', '/foretag/affarer');
    oppnadHar.current = false;
  };

  const lista = (rader: Deal[]) => (
    <GlassCard className="!p-0 overflow-hidden">
      <ul className="divide-y divide-[var(--hair)]">
        {rader.map((d) => {
          const grad = tg(d);
          return (
            <li key={d.id} className="flex items-center">
              <div className="min-w-0 flex-1">
                <Row
                  onClick={() => visa(d)}
                  label={d.titel === d.kund ? d.kund : `${d.kund} · ${d.titel}`}
                  sub={[
                    STATUS_META[d.status].label,
                    kostnadOkand(d) ? 'Kostnad okänd' : `TB ${kr(tb(d))}`,
                    grad !== undefined ? `TG ${grad.toFixed(0)} %` : 'TG saknas',
                    d.innehall?.batteri?.marke,
                    d.saljare,
                    d.stangd ? `stängd ${d.stangd}` : `öppnad ${d.oppnad}`,
                    typeof d.sannolikhet === 'number' ? `${d.sannolikhet} %` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  value={kr(d.varde)}
                />
              </div>
              {/* Hubbens rader kommer tillbaka vid nästa hämtning. */}
              {d.ursprung !== 'crm' && (
                <RaderaKnapp
                  etikett={`Ta bort ${d.titel}`}
                  fraga={`Affären ${d.kund} · ${d.titel} på ${kr(d.varde)} försvinner.`}
                  onRadera={() => removeDeal(d.id)}
                />
              )}
            </li>
          );
        })}
      </ul>
    </GlassCard>
  );

  return (
    <>
      <Block className="!mt-0 !mb-0 !px-4 lg:!px-0">
        <Periodval value={period} onChange={setVald} manader={manader} ovriga={['alla']} />

        {antal.length >= 2 && (
          <GlassCard>
            <span className="micro">Vunna affärer per månad</span>
            <div className="mt-2">
              <ColumnChart
                data={antal.map((m) => ({ label: monthLabel(m.manad), value: m.antal }))}
                format={(n) => `${n} st`}
                height={104}
                vald={valdStapel < 0 ? undefined : valdStapel}
                onValj={(i) => setVald(antal[i].manad === period ? 'alla' : antal[i].manad)}
              />
            </div>
          </GlassCard>
        )}

        <RuleHeading>{vunna.length} vunna</RuleHeading>
        <div className="mb-4 flex gap-1.5">
          {FAKTURAFILTER.map(([f, text]) => (
            <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              <Chip color={filter === f ? 'var(--accent)' : 'var(--ink-3)'}>{text}</Chip>
            </button>
          ))}
        </div>

        {vunna.length === 0 && (
          <GlassCard>
            <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">
              {filter === 'alla' && period === 'alla' ? 'Inga vunna affärer än.' : 'Inga vunna affärer här.'}
            </p>
          </GlassCard>
        )}
        {perManad.map(([m, rader]) => (
          <section key={m} className="mb-5">
            <div className="flex items-baseline justify-between px-1 pb-2">
              <h3 className="micro">
                {monthLongLabel(m)} · {rader.length} st
              </h3>
              <span className="tnum text-[13px] font-medium text-[var(--ink-2)]">
                {kr(rader.reduce((a, d) => a + d.varde, 0))}
              </span>
            </div>
            {lista(rader)}
          </section>
        ))}
        {egnaOvriga.length > 0 && (
          <>
            <RuleHeading>Egna, inte vunna</RuleHeading>
            {lista(egnaOvriga)}
          </>
        )}

        <div className="mt-3 flex gap-2">
          <Button rounded outline onClick={importera}>
            Importera
          </Button>
          <Button
            rounded
            outline
            disabled={deals.length === 0}
            onClick={() =>
              void laddaNer(
                new File([tillCsv(affarstabell(deals))], `affarer-${today()}.csv`, { type: 'text/csv' }),
              )
            }
          >
            Till Excel
          </Button>
        </div>
      </Block>

      <Kundkort
        deal={oppnad ? deals.find((d) => d.id === oppnad) : undefined}
        onClose={stang}
        onAndra={(d) => {
          stang();
          oppnaAffar(d);
        }}
      />
    </>
  );
}
