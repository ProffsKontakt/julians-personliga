'use client';

import { Button } from 'konsta/react';
import { useMemo } from 'react';
import type { PortfolioSummary } from '@/lib/analytics';
import { cashPaKonton } from '@/lib/konton';
import { avkastning, insattPerManad, vardekurva } from '@/lib/sparande';
import { useStore } from '@/lib/store';
import type { CashFlow } from '@/lib/types';
import { kr, monthLabel, pct, today } from '@/lib/utils';
import { ColumnChart, LineChart } from './charts';
import type { Utkast } from './Kassafloden';
import { GlassCard, SectionTitle } from './ui';

/** Vad de egna pengarna blivit, hur jämnt de satts in, och hur värdet rört sig. */
export default function Sparande({
  summary,
  onFlode,
}: {
  summary: PortfolioSummary;
  onFlode: (c: CashFlow | Utkast) => void;
}) {
  const { cashflows, konton, kapitalhistorik } = useStore().state;
  const idag = today();
  const cash = useMemo(() => cashPaKonton(konton), [konton]);
  const a = useMemo(() => avkastning(summary, cash, cashflows, idag), [summary, cash, cashflows, idag]);
  const manader = useMemo(() => insattPerManad(cashflows, idag), [cashflows, idag]);
  const kurva = useMemo(() => vardekurva(kapitalhistorik, cashflows), [kapitalhistorik, cashflows]);
  const senast = cashflows.find((c) => c.type === 'insattning');

  /** Kontot där köpen kostat mer än det som satts in. */
  const brist = konton.find((k) => k.saknas !== undefined);
  const saknas = brist?.saknas ?? a.glapp;

  if (!senast && !brist) return null;

  return (
    <>
      <SectionTitle>Dina egna pengar</SectionTitle>
      <GlassCard className="space-y-4">
        {a.stammer ? (
          <div>
            <p className="text-[14px] text-[var(--ink-2)]">{a.vinst < 0 ? 'Minus' : 'Vuxit med'}</p>
            <p className="tnum text-[28px] font-semibold" style={{ color: a.vinst < 0 ? '#ff6b4a' : 'white' }}>
              {kr(Math.abs(a.vinst))}
              {a.procent !== undefined && (
                <span className="ml-2 text-[16px] font-medium text-[var(--ink-2)]">{pct(a.procent)}</span>
              )}
            </p>
            <p className="text-[13px] leading-relaxed text-[var(--ink-3)]">
              {kr(a.insatt)} insatt är värt {kr(a.varde)}, räknat med cash och allt som är sålt.
            </p>
          </div>
        ) : brist || a.glapp > 0 ? (
          <div className="space-y-3">
            <p className="text-[14px] leading-relaxed text-white/75">
              {brist
                ? `Innehaven på ${brist.namn} har kostat ${kr(saknas)} mer än det som är insatt där.`
                : `${kr(a.insatt)} är inlagt, men innehaven och cashen har kostat ${kr(saknas)} mer än så.`}{' '}
              Tills de insättningarna finns med går vinsten inte att räkna ut.
            </p>
            <Button
              rounded
              outline
              onClick={() =>
                onFlode({ utkast: true, amount: Math.round(saknas), kontoId: brist?.id, note: 'Insatt tidigare' })
              }
            >
              Lägg in {kr(saknas)} som tidigare insatt
            </Button>
          </div>
        ) : (
          <p className="text-[14px] leading-relaxed text-white/75">
            {kr(a.insatt)} är inlagt, men {kr(-a.glapp)} av det syns varken som innehav eller cash. Har du
            köpt något som inte är inlagt, eller stämmer inte cashen på kontot?
          </p>
        )}
        {senast && (
          <Button
            rounded
            className="btn-tron"
            onClick={() => onFlode({ utkast: true, amount: senast.amount, kontoId: senast.kontoId })}
          >
            Sätt in {kr(senast.amount)} igen
          </Button>
        )}
      </GlassCard>

      {manader.length > 1 && (
        <GlassCard className="mt-3">
          <span className="micro">Insatt per månad</span>
          <div className="mt-3">
            <ColumnChart
              data={manader.map((m) => ({ label: monthLabel(m.manad), value: m.belopp }))}
              format={(n) => kr(n)}
              height={104}
            />
          </div>
        </GlassCard>
      )}
      <GlassCard className="mt-3">
        <span className="micro">Värde mot insatt</span>
        <div className="mt-3">
          {kurva.length > 1 ? (
            <LineChart
              data={kurva.map((k) => ({ label: k.dag, value: k.varde, ref: k.insatt, t: Date.parse(k.dag) }))}
              format={(n) => kr(n)}
              namn={['Värde', 'Insatt']}
            />
          ) : (
            <p className="text-[13px] leading-relaxed text-[var(--ink-3)]">
              Kurvan börjar i dag. Värdet sparas de dagar du öppnar appen, och hur det såg ut tidigare går
              inte att veta i efterhand.
            </p>
          )}
        </div>
      </GlassCard>
    </>
  );
}
