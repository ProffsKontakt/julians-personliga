'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { LineChart } from '@/components/charts';
import { IconArrowRight } from '@/components/icons';
import { GlassCard, Siffra } from '@/components/ui';
import type { Kurva } from '@/lib/analys/hamta';
import type { Analys, Period } from '@/lib/analys/tolka';
import { num, pct } from '@/lib/utils';

const PERIOD: [Period, string][] = [['1m', '1 mån'], ['1a', '1 år'], ['3a', '3 år'], ['5a', '5 år'], ['allt', 'Allt']];

const procent = (v: number) => (Math.abs(v) < 1000 ? pct(v) : `${v > 0 ? '+' : ''}${num(v, 0)} %`);

/** Kursen nu och hur den gått, mot något rättvist att jämföra med. */
export default function Kurvkort({ analys: a }: { analys: Analys }) {
  const [tid, setTid] = useState<Period>('1a');
  const [kurvor, setKurvor] = useState<Partial<Record<Period, Kurva | 'fel'>>>({});
  const kurva = kurvor[tid];

  useEffect(() => {
    if (kurva) return;
    let aktuell = true;
    const satt = (k: Kurva | 'fel') => aktuell && setKurvor((alla) => ({ ...alla, [tid]: k }));
    fetch(`/api/analys/${a.typ}/${a.id}/kurva?tid=${tid}`)
      .then(async (r) => satt(r.ok ? ((await r.json()) as Kurva) : 'fel'))
      .catch(() => satt('fel'));
    return () => {
      aktuell = false;
    };
  }, [a.typ, a.id, tid, kurva]);

  const datum = (t: number) =>
    new Date(t).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Stockholm' });

  return (
    <GlassCard accent className="space-y-4">
      <div>
        <p className="tnum text-[32px] leading-tight font-semibold text-white">
          <Siffra>{num(a.kurs.senast, 2)}</Siffra> <span className="text-[17px] text-[var(--ink-2)]">{a.valuta}</span>
        </p>
        <p className="tnum text-[13px] text-[var(--ink-2)]">
          {a.kurs.andring !== null && (
            <span className={a.kurs.andring < 0 ? 'text-[#ff6b4a]' : 'text-[var(--accent)]'}>{pct(a.kurs.andring, 2)} </span>
          )}
          {a.kurs.dag}
        </p>
      </div>
      <div className="min-h-[210px]">
        {kurva === 'fel' ? (
          <div className="py-8 text-center text-[14px] text-white/75">
            <p>Kurvan gick inte att hämta.</p>
            <button
              type="button"
              onClick={() => setKurvor(({ [tid]: _, ...resten }) => resten)}
              className="mt-2 font-medium text-[var(--accent)]"
            >
              Försök igen
            </button>
          </div>
        ) : kurva ? (
          <LineChart
            key={tid}
            format={procent}
            namn={kurva.jamfort ? [a.namn, kurva.jamfort] : undefined}
            data={kurva.punkter.map((p) => ({
              t: p.t,
              value: p.v,
              ref: p.ref,
              label: `${datum(p.t)}${p.kurs === undefined ? '' : ` · ${num(p.kurs, 2)}`}`,
            }))}
          />
        ) : (
          <p className="py-8 text-center text-[14px] text-[var(--ink-3)]">Läser kurvan…</p>
        )}
      </div>
      <div className="flex justify-between gap-1" role="group" aria-label="Period">
        {PERIOD.map(([p, namn]) => (
          <button
            key={p}
            type="button"
            aria-pressed={p === tid}
            onClick={() => setTid(p)}
            className="tryck flex-1 rounded-full border py-2 text-[13px] font-medium"
            style={{ color: p === tid ? 'var(--accent)' : 'var(--ink-2)', borderColor: p === tid ? 'var(--accent)' : 'var(--hair)' }}
          >
            {namn}
          </button>
        ))}
      </div>
      <Link href={`/kapital/graf/${a.typ}/${a.id}`} prefetch className="flex items-center justify-between gap-3 text-[15px] font-medium text-[var(--accent)]">
        Öppna grafen med verktyg
        <IconArrowRight className="h-5 w-5" />
      </Link>
      {a.typ !== 'fond' && (
        <p className="text-[12px] text-[var(--ink-3)]">
          I {a.valuta === 'SEK' ? 'kronor' : a.valuta} och utan utdelningar{a.typ === 'aktie' && kurva && kurva !== 'fel' && kurva.jamfort ? ', även för index' : ''}.
        </p>
      )}
    </GlassCard>
  );
}
