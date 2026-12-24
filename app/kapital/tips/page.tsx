'use client';

import { Block } from 'konsta/react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import Facit from '@/components/marknad/Facit';
import Lista from '@/components/marknad/Lista';
import Tipsvy from '@/components/marknad/Tipsvy';
import { useTips } from '@/components/marknad/useTips';
import Shell from '@/components/Shell';
import { GlassCard, Tabs } from '@/components/ui';
import type { Marknadslage } from '@/lib/marknad/lager';
import { useStore } from '@/lib/store';

type Vy = 'tips' | 'fond' | 'aktie' | 'facit';

/** Äldre än så här läses listorna om när sidan öppnas. */
const FARSK = 20 * 60 * 60_000;

export default function TipsPage() {
  const { ready, marknad } = useStore();
  const { lage: lasLage, uppdatera, version, pagar, fel } = marknad;
  const [vy, setVy] = useState<Vy>('tips');
  const [lage, setLage] = useState<Marknadslage[] | null>(null);
  const [lasfel, setLasfel] = useState<string | null>(null);
  const tips = useTips();

  useEffect(() => {
    if (!ready) return;
    let kvar = true;
    lasLage()
      .then((l) => {
        if (!kvar) return;
        setLage(l);
        setLasfel(null);
        const gammal = (['fond', 'aktie'] as const).some(
          (s) => !l.some((r) => r.slag === s && Date.now() - Date.parse(r.uppdaterad) < FARSK),
        );
        // Bara vid öppningen: gick det inte då står felet kvar med en knapp.
        if (gammal && version === 0) void uppdatera();
      })
      .catch((e) => kvar && setLasfel(e instanceof Error ? e.message : 'Listorna gick inte att läsa.'));
    return () => {
      kvar = false;
    };
  }, [ready, lasLage, uppdatera, version]);

  const senast = lage?.length ? lage.reduce((a, r) => (r.uppdaterad < a ? r.uppdaterad : a), lage[0].uppdaterad) : null;
  const visatFel = lasfel ?? tips.fel ?? fel;

  return (
    <Shell
      title="Köptips"
      subtitle={
        pagar
          ? 'Läser in fonder och aktier…'
          : senast
            ? `Listorna inlästa ${new Date(senast).toLocaleString('sv-SE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Stockholm' })}`
            : lage
              ? 'Inget inläst än'
              : 'Läser…'
      }
    >
      <Block className="!mt-3 !mb-0 space-y-3">
        <Link href="/kapital" prefetch className="inline-block py-1 text-[14px] font-medium text-[var(--accent)]">
          Till Kapital
        </Link>
        <Tabs
          value={vy}
          onChange={setVy}
          options={
            [
              ['tips', 'Tips'],
              ['fond', 'Fonder'],
              ['aktie', 'Aktier'],
              ['facit', 'Facit'],
            ] as const
          }
        />
        {visatFel && (
          <GlassCard>
            <p role="alert" className="text-[14px] leading-relaxed text-white/75">
              {visatFel}
            </p>
            <button
              type="button"
              disabled={pagar}
              onClick={() => void uppdatera()}
              className="mt-2 text-[14px] font-medium text-[var(--accent)]"
            >
              {pagar ? 'Hämtar…' : 'Hämta igen'}
            </button>
          </GlassCard>
        )}
      </Block>

      {vy === 'tips' ? (
        <Tipsvy lage={tips} />
      ) : vy === 'facit' ? (
        <Facit lage={tips} />
      ) : (
        <Lista key={vy} slag={vy} lage={lage ?? []} />
      )}
    </Shell>
  );
}
