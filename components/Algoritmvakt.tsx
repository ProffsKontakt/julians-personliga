'use client';

import { useEffect } from 'react';
import { useStore } from '@/lib/store';
import { today } from '@/lib/utils';

const NYCKEL = 'jarvis.algoritm.fragad';
/** Appen ska ha hunnit bli klar. Omgången har ingen brådska. */
const VANTAN = 15_000;

/**
 * Frågar en gång om dagen om det simulerade kontot ska få en omgång. Servern avgör: är kontot inte
 * startat, pausat eller nyss kört händer ingenting. Appen har ingen nyckel som når databasen utan
 * den inloggade, så nya beslut tas när appen öppnas. Stopp och köp räknas ändå till rätt dag.
 */
export default function Algoritmvakt() {
  const { ready, user } = useStore();
  useEffect(() => {
    if (!ready || !user) return;
    const id = setTimeout(() => {
      try {
        const nyckel = `${user.id}:${today()}`;
        if (localStorage.getItem(NYCKEL) === nyckel) return;
        localStorage.setItem(NYCKEL, nyckel);
      } catch {
        // Går det inte att minnas att frågan är ställd ställs den inte alls.
        return;
      }
      fetch('/api/kapital/algoritm/omgang', { method: 'POST', body: '{"auto":true}' }).catch(() => {});
    }, VANTAN);
    return () => clearTimeout(id);
  }, [ready, user]);
  return null;
}
