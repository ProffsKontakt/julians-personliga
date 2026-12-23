'use client';

import { Button } from 'konsta/react';
import { useState } from 'react';
import { GlassCard } from '@/components/ui';
import { laddaNer } from '@/lib/laddaner';
import { useStore } from '@/lib/store';
import { num, today } from '@/lib/utils';

export default function Sakerhetskopia() {
  const { exportera, senasteKopia, setSenasteKopia, error } = useStore();
  const [arbetar, setArbetar] = useState(false);
  const [fel, setFel] = useState(false);
  const [klar, setKlar] = useState<{ fil: File; rader: number } | null>(null);

  async function skapa() {
    setArbetar(true);
    setFel(false);
    const kopia = await exportera();
    setArbetar(false);
    if (!kopia) return setFel(true);
    setKlar({
      rader: Object.values(kopia.tabeller).reduce((a, r) => a + r.length, 0),
      fil: new File([JSON.stringify(kopia, null, 1)], `jarvis-${today()}.json`, {
        type: 'application/json',
      }),
    });
  }

  return (
    <GlassCard className="space-y-3">
      <p className="text-[13px] leading-relaxed text-[var(--ink-3)]">
        En fil med allt du har lagt in, utom kvittobilderna. Filen är inte krypterad, så spara den
        där bara du kommer åt den.
      </p>
      <p className="text-[13px] text-[var(--ink-2)]">
        {senasteKopia ? `Senast sparad på den här enheten: ${senasteKopia}` : 'Ingen kopia sparad på den här enheten än.'}
      </p>
      {klar ? (
        // Två steg: Safari kräver ett nytt klick för att lämna över filen.
        <Button
          rounded
          className="btn-tron"
          onClick={() =>
            void laddaNer(klar.fil).then((ok) => {
              if (ok) setSenasteKopia(today());
            })
          }
        >
          Spara filen, {num(klar.rader)} rader
        </Button>
      ) : (
        <Button rounded outline onClick={() => void skapa()} disabled={arbetar}>
          {arbetar ? 'Hämtar allt…' : 'Skapa säkerhetskopia'}
        </Button>
      )}
      {fel && (
        <p role="alert" className="text-[13px] leading-relaxed text-[#ff6b4a]">
          Ingen kopia skapades. {error}
        </p>
      )}
    </GlassCard>
  );
}
