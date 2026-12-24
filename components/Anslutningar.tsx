'use client';

import { Button } from 'konsta/react';
import { useState } from 'react';
import type { Anslutning } from '@/app/api/status/route';
import { IconCheck, IconWarning } from '@/components/icons';
import { GlassCard } from '@/components/ui';

/** Varför rummet rör sig eller inte på just den här enheten. `data-rymd` sätts av <Rymd>. */
function animeringar(): Anslutning {
  const lage = document.documentElement.dataset.rymd;
  return {
    namn: 'Animeringar',
    anvands: 'Rummet, kärnan och övergångarna',
    ok: lage === '' || lage === 'sparsam',
    text:
      lage === ''
        ? 'På.'
        : lage === 'sparsam'
          ? 'På, med färre bilder eftersom enheten inte hinner med.'
          : lage === 'stilla'
            ? 'Avstängda. Du har valt att följa enheten, och där är Minska rörelse påslaget. Välj Full rörelse under Rörelse här på sidan.'
            : 'Enhetens grafik är inte igång. Ladda om appen.',
  };
}

export default function Anslutningar() {
  const [svar, setSvar] = useState<Anslutning[] | null>(null);
  const [fel, setFel] = useState<string | null>(null);
  const [provar, setProvar] = useState(false);

  async function prova() {
    setProvar(true);
    setFel(null);
    try {
      const res = await fetch('/api/status');
      const kropp = await res.json();
      if (res.ok) setSvar([...kropp.anslutningar, animeringar()]);
      else setFel(kropp.message);
    } catch {
      setFel('Kontrollen gick inte att köra. Försök igen om en stund.');
    }
    setProvar(false);
  }

  return (
    <GlassCard className="space-y-3">
      <p className="text-[13px] leading-relaxed text-[var(--ink-3)]">
        Provar tjänsterna som appen hämtar data från.
      </p>
      {svar && (
        <ul className="divide-y divide-[var(--hair)]">
          {svar.map((a) => (
            <li key={a.namn} className="flex items-start gap-3 py-2.5">
              {a.ok ? (
                <IconCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" />
              ) : (
                <IconWarning className="mt-0.5 h-5 w-5 shrink-0 text-[#ff6b4a]" />
              )}
              <div className="min-w-0">
                <p className="text-[15px] text-white">{a.namn}</p>
                <p className="text-[12px] text-[var(--ink-3)]">{a.anvands}</p>
                <p className="mt-0.5 text-[13px] leading-relaxed break-words text-[var(--ink-2)]">{a.text}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {fel && (
        <p role="alert" className="text-[13px] leading-relaxed text-[#ff6b4a]">
          {fel}
        </p>
      )}
      <Button rounded outline onClick={() => void prova()} disabled={provar}>
        {provar ? 'Provar…' : svar ? 'Prova igen' : 'Prova anslutningarna'}
      </Button>
    </GlassCard>
  );
}
