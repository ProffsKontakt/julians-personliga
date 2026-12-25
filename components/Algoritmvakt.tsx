'use client';

import { useEffect } from 'react';
import { korOmgang } from '@/lib/algoritm/kor';
import { useStore } from '@/lib/store';
import { today } from '@/lib/utils';

const NYCKEL = 'jarvis.algoritm.fragad';
/** Appen ska ha hunnit bli klar. Omgången har ingen brådska. */
const VANTAN = 15_000;

/**
 * Frågar en gång om dagen om det simulerade kontot ska få en omgång. Servern avgör: är kontot inte
 * startat, pausat eller nyss kört händer ingenting. Appen har ingen nyckel som når databasen utan
 * den inloggade, så nya beslut tas när appen öppnas. Stopp och köp räknas ändå till rätt dag.
 *
 * Att frågan är ställd minns den först när även omgången är beställd. Stängs appen under den breda granskningen
 * görs den klart på servern, och omgången tas nästa gång appen öppnas samma dag.
 */
export default function Algoritmvakt() {
  const { ready, user } = useStore();
  useEffect(() => {
    if (!ready || !user) return;
    const id = setTimeout(() => {
      const nyckel = `${user.id}:${today()}`;
      try {
        if (localStorage.getItem(NYCKEL) === nyckel) return;
      } catch {
        // Går det inte att minnas att frågan är ställd ställs den inte alls.
        return;
      }
      korOmgang(true, () => localStorage.setItem(NYCKEL, nyckel)).catch(() => {});
    }, VANTAN);
    return () => clearTimeout(id);
  }, [ready, user]);
  return null;
}
