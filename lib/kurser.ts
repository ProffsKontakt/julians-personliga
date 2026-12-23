'use client';

import { useEffect, useRef, useState } from 'react';
import { nyaKurser, papperslista } from './exponering';
import type { Kurssvar } from './kurstolk';
import { useStore } from './store';

const VILA = 30 * 60 * 1000;
let senast = { fraga: '', tid: 0, besked: null as string | null };

/**
 * Hämtar dagens kurs för varje innehav och valutakurserna de räknas om med,
 * och sparar dem. Körs när en vy som visar portföljvärdet öppnas, högst en
 * gång per halvtimme. Svarar med det som inte gick, i klartext.
 */
export function useKurser(): string | null {
  const { state, ready, savePrices, setValutor } = useStore();
  const [besked, setBesked] = useState<string | null>(senast.besked);
  const papper = ready ? papperslista(state.holdings) : [];
  const valutor = state.holdings.some((h) => h.currency !== 'SEK');
  const fraga = papper.length > 0 || valutor ? JSON.stringify({ papper, valutor }) : '';
  const nu = useRef({ state, savePrices, setValutor });
  nu.current = { state, savePrices, setValutor };

  useEffect(() => {
    if (!fraga || (senast.fraga === fraga && Date.now() - senast.tid < VILA)) return;
    senast = { fraga, tid: Date.now(), besked: null };
    void (async () => {
      let text: string | null;
      try {
        const res = await fetch('/api/kurser', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: fraga,
        });
        const svar: Kurssvar & { message?: string } = await res.json();
        if (!res.ok) throw new Error(svar.message);
        if (svar.valutor) nu.current.setValutor(svar.valutor);
        const nya = nyaKurser(nu.current.state.holdings, svar.kurser);
        if (nya.length > 0) await nu.current.savePrices(nya);
        const rader = [
          ...(svar.fel.length > 0
            ? [`${svar.fel.join(' och ')} svarade inte. Du ser de senast sparade kurserna.`]
            : []),
          ...svar.saknas.map(({ nyckel, valutor: v }) => {
            const [vad, valuta] = nyckel.split('|');
            const namn =
              nu.current.state.holdings.find((h) => (h.isin ?? h.ticker) === vad)?.name ?? vad;
            return v.length > 0
              ? `${namn} handlas i ${v.join(' och ')}, inte i ${valuta}. Ändra valutan på innehavet så hämtas kursen.`
              : `Ingen kurs hittades för ${namn}.`;
          }),
        ];
        text = rader.join(' ') || null;
      } catch {
        senast.tid = 0;
        text = 'Kurserna gick inte att hämta. Du ser de senast sparade.';
      }
      if (senast.fraga === fraga) senast.besked = text;
      setBesked(text);
    })();
  }, [fraga]);

  return besked;
}
