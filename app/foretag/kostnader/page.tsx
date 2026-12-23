'use client';

import { Block } from 'konsta/react';
import { useMemo, useState } from 'react';
import CostForm from '@/components/foretag/CostForm';
import { useForetag } from '@/components/foretag/Ram';
import { RaderaKnapp } from '@/components/sparning';
import { GlassCard, Row, RuleHeading, StatTile } from '@/components/ui';
import { galler } from '@/lib/fastakostnader';
import { COST_META } from '@/lib/foretag';
import { useStore } from '@/lib/store';
import type { FixedCost } from '@/lib/types';
import { kr, monthLabel, monthLongLabel } from '@/lib/utils';

export default function KostnaderPage() {
  const { saveFixedCosts, removeFixedCost } = useStore();
  const { costs, manad } = useForetag();
  const [oppen, setOppen] = useState(false);
  const [andras, setAndras] = useState<FixedCost | undefined>();
  // Byts efter varje sparad rad, så nästa formulär börjar tomt. Avbryter man
  // ligger det påbörjade kvar.
  const [omgang, setOmgang] = useState(0);
  const stang = () => {
    setOppen(false);
    setAndras(undefined);
  };
  const summa = costs.filter((c) => galler(c, manad)).reduce((a, c) => a + c.belopp, 0);

  // Avslutade sist: de förklarar gamla resultat men är sällan det man söker.
  const aterkommande = useMemo(() => {
    const avslutad = (c: FixedCost) => Number(!!c.slutar && c.slutar < manad);
    return costs
      .filter((c) => c.aterkommer)
      .sort((a, b) => avslutad(a) - avslutad(b) || b.belopp - a.belopp);
  }, [costs, manad]);

  const enstaka = useMemo(() => {
    const map = new Map<string, FixedCost[]>();
    for (const c of costs) {
      if (!c.aterkommer) map.set(c.manad, [...(map.get(c.manad) ?? []), c]);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [costs]);

  const rad = (c: FixedCost) => (
    <li key={c.id} className="flex items-center">
      <div className="min-w-0 flex-1">
        <Row
          onClick={c.ursprung === 'crm' ? undefined : () => {
            setAndras(c);
            setOppen(true);
          }}
          label={COST_META[c.kategori]}
          sub={[c.aterkommer ? loptid(c, manad) : null, c.note].filter(Boolean).join(' · ')}
          value={kr(c.belopp)}
        />
      </div>
      {c.ursprung !== 'crm' && (
        <RaderaKnapp
          etikett={`Ta bort ${COST_META[c.kategori]}`}
          fraga={
            c.aterkommer
              ? `${COST_META[c.kategori]} ${kr(c.belopp)} försvinner ur alla månader, även ur tidigare resultat. Ska kostnaden bara sluta löpa, öppna den och fyll i en sista månad i stället.`
              : `${COST_META[c.kategori]} ${kr(c.belopp)} för ${monthLabel(c.manad)} försvinner.`
          }
          onRadera={() => removeFixedCost(c.id)}
        />
      )}
    </li>
  );

  return (
    <>
      <Block className="!mt-0 !mb-0 !px-4 lg:!px-0">
      <RuleHeading
        action={
          <button
            onClick={() => setOppen(true)}
            className="text-[12px] font-semibold tracking-[0.08em] uppercase"
            style={{ color: 'var(--accent)' }}
          >
            Lägg till
          </button>
        }
      >
        Fasta kostnader
      </RuleHeading>
      {costs.length === 0 ? (
        <GlassCard>
          <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">
            Inga fasta kostnader inlagda. Utan dem är resultatet på översikten lika med
            täckningsbidraget — alltså för högt.
          </p>
        </GlassCard>
      ) : (
        <StatTile label={monthLongLabel(manad)} value={kr(summa)} hint="Dras av på resultatraden" />
      )}

      {aterkommande.length > 0 && (
        <>
          <RuleHeading>Varje månad</RuleHeading>
          <GlassCard className="!p-0 overflow-hidden">
            <ul className="divide-y divide-[var(--hair)]">{aterkommande.map(rad)}</ul>
          </GlassCard>
        </>
      )}

      {enstaka.length > 0 && (
        <>
          <RuleHeading>Enstaka månader</RuleHeading>
          {enstaka.map(([m, rader]) => (
            <div key={m} className="mb-3">
              <div className="flex items-baseline justify-between px-1 pb-2">
                <span className="micro">{monthLabel(m)}</span>
                <span className="tnum text-[13px] font-medium text-[var(--ink-2)]">
                  {kr(rader.reduce((a, c) => a + c.belopp, 0))}
                </span>
              </div>
              <GlassCard className="!p-0 overflow-hidden">
                <ul className="divide-y divide-[var(--hair)]">{rader.map(rad)}</ul>
              </GlassCard>
            </div>
          ))}
        </>
      )}
      </Block>

      <CostForm
        key={andras?.id ?? `kostnad-${omgang}`}
        opened={oppen}
        initial={andras}
        onClose={stang}
        onSave={async (rader) => {
          if (!(await saveFixedCosts(rader))) return false;
          stang();
          setOmgang((n) => n + 1);
          return true;
        }}
      />
    </>
  );
}

function loptid(c: FixedCost, manad: string): string {
  const start = `${c.manad > manad ? 'börjar' : 'från'} ${monthLabel(c.manad)}`;
  if (!c.slutar) return start;
  return `${start} · ${c.slutar < manad ? 'slutade' : 'till och med'} ${monthLabel(c.slutar)}`;
}
