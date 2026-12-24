'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Dagspris } from '@/lib/marknad/lager';
import { useStore } from '@/lib/store';
import type { Tips, Tipsstatus } from '@/lib/types';

export interface Tipslage {
  /** `null` tills de lästs. */
  tips: Tips[] | null;
  priser: Map<string, Dagspris>;
  index: Dagspris | undefined;
  fel: string | null;
  lasOm: () => Promise<void>;
  /** Svarar med felet, eller `null` när det gick bra. */
  sattStatus: (id: string, status: Tipsstatus) => Promise<string | null>;
}

const TOMT = { tips: null, priser: new Map<string, Dagspris>(), index: undefined };

/** Alla tips med dagens kurser. Delas av Tips och Facit. */
export function useTips(): Tipslage {
  const { ready, marknad } = useStore();
  const { tips: las, sattStatus: skriv, version } = marknad;
  const [data, setData] = useState<Pick<Tipslage, 'tips' | 'priser' | 'index'>>(TOMT);
  const [fel, setFel] = useState<string | null>(null);

  const lasOm = useCallback(async () => {
    try {
      setData(await las());
      setFel(null);
    } catch (e) {
      setFel(e instanceof Error ? e.message : 'Tipsen gick inte att läsa.');
    }
  }, [las]);
  useEffect(() => {
    if (ready) void lasOm();
  }, [ready, lasOm, version]);

  return {
    ...data,
    fel,
    lasOm,
    sattStatus: async (id, status) => {
      try {
        await skriv(id, status);
        await lasOm();
        return null;
      } catch (e) {
        return e instanceof Error ? e.message : 'Det gick inte att spara.';
      }
    },
  };
}
