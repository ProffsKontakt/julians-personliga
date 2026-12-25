'use client';

import { useEffect, useRef, useState } from 'react';
import type { Notering } from '@/lib/kurstolk';
import type { Graftyp } from '@/lib/teknik/ljus';

export interface Traff {
  typ: Graftyp;
  id: string;
  titel: string;
  valuta: string;
}
export const TYPNAMN: Record<Graftyp, string> = { aktie: 'Aktie', etf: 'Börshandlad fond', fond: 'Fond', krypto: 'Kryptovaluta' };

/** Kryptovalutor har bara grafen, de andra har en egen sida. */
export const papperssida = (n: { typ: string; id: string }) =>
  n.typ === 'krypto' ? `/kapital/graf/krypto/${n.id}` : `/kapital/analys/${n.typ}/${n.id}`;

export async function slaUpp(q: string): Promise<{ traffar: Notering[]; mynt: { id: string; namn: string }[] }> {
  const res = await fetch(`/api/analys/sok?q=${encodeURIComponent(q)}`);
  const s = await res.json();
  if (!res.ok) throw new Error(s.message);
  return s;
}

/** Träffarna för texten, eller `null` innan man skrivit något. Ett äldre svar visas aldrig. */
export function usePapperssok(text: string) {
  const [traffar, setTraffar] = useState<Traff[] | null>(null);
  const [fel, setFel] = useState<string | null>(null);
  const omgang = useRef(0);
  useEffect(() => {
    const q = text.trim();
    if (q.length < 2) {
      setTraffar(null);
      setFel(null);
      return;
    }
    const min = ++omgang.current;
    const id = setTimeout(async () => {
      try {
        const s = await slaUpp(q);
        if (min !== omgang.current) return;
        setTraffar([...s.mynt.map((m): Traff => ({ typ: 'krypto', id: m.id, titel: `${m.namn} (${m.id})`, valuta: 'USD' })), ...s.traffar]);
        setFel(null);
      } catch (e) {
        if (min === omgang.current) setFel(e instanceof Error ? e.message : 'Sökningen svarade inte.');
      }
    }, 350);
    return () => {
      clearTimeout(id);
      omgang.current++;
    };
  }, [text]);
  return { traffar, fel };
}
