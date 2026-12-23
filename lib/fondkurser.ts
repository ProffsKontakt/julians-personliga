'use client';

import { useEffect, useRef, useState } from 'react';
import { arFond, nyaKurser } from './exponering';
import { useStore } from './store';

const VILA = 30 * 60 * 1000;
let senast = { nyckel: '', tid: 0 };

/**
 * Hämtar dagens kurs för varje kopplad fond och sparar den. Körs när en vy
 * som visar portföljvärdet öppnas, högst en gång per halvtimme.
 */
export function useFondkurser(): string | null {
  const { state, ready, savePrices } = useStore();
  const [fel, setFel] = useState<string | null>(null);
  const isin = ready
    ? state.holdings.flatMap((h) => (arFond(h) && h.isin ? [h.isin] : [])).sort().join(',')
    : '';
  const holdings = useRef(state.holdings);
  holdings.current = state.holdings;
  const spara = useRef(savePrices);
  spara.current = savePrices;

  useEffect(() => {
    if (!isin || (senast.nyckel === isin && Date.now() - senast.tid < VILA)) return;
    senast = { nyckel: isin, tid: Date.now() };
    void (async () => {
      try {
        const res = await fetch('/api/fonder/kurser', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isin: isin.split(',') }),
        });
        const svar = await res.json();
        if (!res.ok) throw new Error(svar.message);
        const nya = nyaKurser(holdings.current, svar.kurser);
        if (nya.length > 0) await spara.current(nya);
        setFel(svar.fel.length > 0 ? `${svar.fel.join(' och ')} svarade inte. Kurserna därifrån är de senast sparade.` : null);
      } catch {
        senast = { nyckel: '', tid: 0 };
        setFel('Fondkurserna gick inte att hämta. Du ser de senast sparade.');
      }
    })();
  }, [isin]);

  return fel;
}
