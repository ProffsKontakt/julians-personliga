'use client';

import { useCallback, useEffect, useState } from 'react';
import { arFond, slaIhop, tackning, type Innehavssvar, type SparatSvar } from './exponering';
import type { Holding } from './types';

const NYCKEL = 'jarvis.fonder';
/** Fondernas innehav ändras en gång i månaden eller kvartalet. */
const FARSKT = 6 * 3600_000;

/** localStorage kan kasta i privat läge. Då hämtas svaret varje gång. */
function las(): SparatSvar | null {
  try {
    return JSON.parse(window.localStorage.getItem(NYCKEL) ?? 'null') as SparatSvar | null;
  } catch {
    return null;
  }
}

/** Vid utloggning: vilka fonder man äger ska inte ligga kvar i telefonen. */
export function glomFondsvar(): void {
  try {
    window.localStorage.removeItem(NYCKEL);
  } catch {
    /* ignoreras */
  }
}

/**
 * Vad fonderna äger. Hämtas redan när Kapital öppnas, och det senaste svaret
 * visas direkt medan ett nytt läses i bakgrunden. Dagen innehaven gäller står
 * alltid i vyn.
 */
export function useFondinnehav(holdings: Holding[], redo: boolean) {
  const [svar, setSvar] = useState<Innehavssvar | null>(null);
  const [fel, setFel] = useState<string | null>(null);
  const [forsok, setForsok] = useState(0);

  const lista = (fond: boolean) => [
    ...new Set(holdings.flatMap((h) => (h.isin && arFond(h) === fond ? [h.isin] : []))),
  ].sort();
  const fraga = JSON.stringify({ fonder: lista(true), aktier: lista(false) });

  useEffect(() => {
    if (!redo) return;
    let aktuell = true;
    const f = JSON.parse(fraga) as { fonder: string[]; aktier: string[] };
    const sparat = las();
    const direkt = tackning(sparat, f);
    setSvar(direkt);
    setFel(null);
    if (direkt && (f.fonder.length + f.aktier.length === 0 || Date.now() - (sparat?.hamtat ?? 0) < FARSKT)) return;

    void (async () => {
      try {
        const res = await fetch('/api/fonder/innehav', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: fraga,
        });
        const nytt = await res.json();
        if (!res.ok) throw new Error(nytt.message);
        if (!aktuell) return;
        const { visa, spara } = slaIhop(sparat, nytt as Innehavssvar, f, Date.now());
        setSvar(visa);
        try {
          window.localStorage.setItem(NYCKEL, JSON.stringify(spara));
        } catch {
          /* ignoreras */
        }
      } catch {
        // Finns ett sparat svar står det kvar.
        if (aktuell && !direkt) setFel('Det gick inte att hämta vad fonderna äger. Försök igen om en stund.');
      }
    })();
    return () => {
      aktuell = false;
    };
  }, [fraga, forsok, redo]);

  const igen = useCallback(() => setForsok((n) => n + 1), []);
  return { svar, fel, igen };
}
