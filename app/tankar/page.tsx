'use client';

import { Block } from 'konsta/react';
import { useState } from 'react';
import { IconPlus } from '@/components/icons';
import Shell from '@/components/Shell';
import { Board, Tankeark } from '@/components/Tankar';
import { useStore } from '@/lib/store';
import type { Tanke } from '@/lib/types';

export default function TankarPage() {
  const { state, ready } = useStore();
  const [vald, setVald] = useState<Tanke | null | undefined>(undefined);
  const antal = state.tankar.filter((t) => t.lage !== 'klar').length;

  return (
    <Shell
      title="Tankeboard"
      subtitle={ready ? `${antal} ${antal === 1 ? 'tanke' : 'tankar'} att ta vidare` : undefined}
      right={
        <button type="button" onClick={() => setVald(null)} aria-label="Ny tanke med anteckning" className="text-[var(--accent)]">
          <IconPlus className="h-6 w-6" />
        </button>
      }
    >
      <Block className="!mt-0 !mb-0 !px-4 lg:!px-0">
        <Board onOppna={setVald} />
      </Block>
      <Tankeark tanke={vald} onClose={() => setVald(undefined)} />
    </Shell>
  );
}
