'use client';

import { useMemo } from 'react';
import { valuate } from '@/lib/analytics';
import { arFond, genomlysPortfolj } from '@/lib/exponering';
import { useFondinnehav } from '@/lib/fondsvar';
import { cashPaKonton } from '@/lib/konton';
import { useStore } from '@/lib/store';

/** Portföljen, och hur den får beskrivas för modellen. */
export function usePortfolj() {
  const { state, ready, valutor } = useStore();
  const { svar } = useFondinnehav(state.holdings, ready);
  const varden = useMemo(() => valuate(state.holdings, valutor.kurser), [state.holdings, valutor]);
  const placerat = varden.reduce((a, v) => a + v.marketValue, 0);

  /** Andelar, aldrig kronor. */
  function andelar() {
    const genom = svar && placerat > 0 ? genomlysPortfolj(varden, svar) : null;
    const topp = (rader: { label: string; value: number }[] = []) =>
      rader.slice(0, 12).map((r) => ({ namn: r.label, andel: r.value / placerat }));
    return {
      innehav: varden
        .filter((v) => v.marketValue > 0)
        .map(({ holding: h, marketValue }) => ({
          namn: h.name,
          andel: marketValue / placerat,
          sort: arFond(h) ? 'fond' : 'aktie',
          valuta: h.currency,
        })),
      sektorer: topp(genom?.sektorer),
      lander: topp(genom?.lander),
      bolag: topp(genom?.bolag),
    };
  }

  return { varden, svar, placerat, totalt: placerat + cashPaKonton(state.konton).summa, andelar };
}
