'use client';

import { Button } from 'konsta/react';
import { useState, useSyncExternalStore } from 'react';
import {
  fragaOmLutning,
  harLutning,
  lasLutning,
  lasRorelse,
  sattLutning,
  sattRorelse,
  vidAndrad,
} from '@/lib/rorelse';
import { GlassCard, Tabs } from './ui';

/** Hur mycket appen rör sig på den här enheten. */
export default function Rorelse() {
  const val = useSyncExternalStore(vidAndrad, lasRorelse, () => 'full' as const);
  const lutning = useSyncExternalStore(vidAndrad, lasLutning, () => false);
  const kan = useSyncExternalStore(vidAndrad, harLutning, () => false);
  const [nekad, setNekad] = useState(false);

  return (
    <GlassCard className="space-y-3">
      <Tabs
        value={val}
        onChange={sattRorelse}
        options={[['full', 'Full rörelse'], ['enhet', 'Följ enheten']] as const}
      />
      <p className="text-[13px] leading-relaxed text-[var(--ink-3)]">
        {val === 'full'
          ? 'Appen rör sig även om enheten har Minska rörelse påslaget.'
          : 'Är Minska rörelse påslaget i enheten står appen stilla.'}
      </p>
      {kan && (
        <div className="hair-t space-y-3 pt-3">
          <p className="text-[13px] leading-relaxed text-[var(--ink-3)]">
            Kärnan kan följa hur du håller telefonen. En iPhone frågar om lov och kan fråga igen när
            appen öppnas.
          </p>
          <Button
            rounded
            outline
            onClick={async () => {
              const pa = lutning || (await fragaOmLutning());
              setNekad(!pa);
              if (pa) sattLutning(!lutning);
            }}
          >
            {lutning ? 'Sluta följa telefonen' : 'Låt kärnan följa telefonen'}
          </Button>
          {nekad && (
            <p role="alert" className="text-[13px] leading-relaxed text-[#ff6b4a]">
              Telefonen sa nej. Stäng appen helt och öppna den igen för att få frågan på nytt.
            </p>
          )}
        </div>
      )}
    </GlassCard>
  );
}
