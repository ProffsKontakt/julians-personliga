'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Strangrad } from '@/lib/analys/svar';

/** Servern ger upp före det här. */
const LANGST = 5 * 60_000;
const PAUS = 4_000;

export interface Pagar {
  id: string;
  /** `null` när sidan öppnats på nytt: frågan står inte i telefonen. */
  fraga: string | null;
  svar: string;
  lage: 'tanker' | 'soker' | 'skriver' | 'vantar';
  /** Kronorna som svaret får hänvisa till, när rutten skickar dem. */
  belopp?: Record<string, number>;
}
export type Klar = Extract<Strangrad, { t: 'klar' }>;

/** Vilken fråga som väntar på svar, om sidan lämnas medan det skrivs. */
function minns(nyckel: string, v: string | null) {
  try {
    if (v) window.localStorage.setItem(nyckel, v);
    else window.localStorage.removeItem(nyckel);
  } catch {
    /* privat läge */
  }
}
function minne(nyckel: string): { id: string; plats: string; start: number } | null {
  try {
    return JSON.parse(window.localStorage.getItem(nyckel) ?? 'null');
  } catch {
    return null;
  }
}

/**
 * Frågor vars svar strömmas och sparas på servern. Bryts strömmen, eller lämnas
 * sidan, läses det sparade svaret i stället.
 */
export function useStromsvar<R extends { id: string }>({
  nyckel,
  plats,
  url,
  redo,
  las,
  tillRad,
}: {
  nyckel: string;
  /** Skiljer samtal med samma nyckel åt. */
  plats: string;
  url: string;
  redo: boolean;
  /** Det sparade samtalet, äldst först. Måste vara stabil mellan renderingar. */
  las: () => Promise<R[]>;
  tillRad: (id: string, fraga: string, klar: Klar, belopp: Record<string, number>) => R;
}) {
  const [rader, setRader] = useState<R[] | null>(null);
  const [pagar, setPagar] = useState<Pagar | null>(null);
  const [fel, setFel] = useState<string | null>(null);
  const kvar = useRef(true);
  useEffect(() => {
    kvar.current = true;
    return () => {
      kvar.current = false;
    };
  }, []);

  const lasOm = useCallback(async () => {
    const r = await las();
    if (kvar.current) setRader(r);
    return r;
  }, [las]);

  /** Strömmen bröts, men servern skriver klart. Titta tills svaret ligger där. */
  const vanta = useCallback(
    async (id: string, start: number) => {
      while (kvar.current && Date.now() - start < LANGST) {
        const r = await lasOm().catch(() => null);
        if (r?.some((x) => x.id === id)) {
          minns(nyckel, null);
          if (kvar.current) setPagar(null);
          return;
        }
        await new Promise((klar) => setTimeout(klar, PAUS));
      }
      if (!kvar.current) return;
      minns(nyckel, null);
      setPagar(null);
      setFel('Svaret blev aldrig klart. Ställ frågan igen.');
    },
    [lasOm, nyckel],
  );

  useEffect(() => {
    if (!redo) return;
    void lasOm()
      .then((r) => {
        const m = minne(nyckel);
        if (!m || m.plats !== plats) return;
        if (r.some((x) => x.id === m.id) || Date.now() - m.start > LANGST) return minns(nyckel, null);
        setPagar({ id: m.id, fraga: null, svar: '', lage: 'vantar' });
        void vanta(m.id, m.start);
      })
      .catch((e) => kvar.current && setFel(e instanceof Error ? e.message : 'Frågorna gick inte att läsa.'));
  }, [redo, lasOm, vanta, nyckel, plats]);

  async function skicka(text: string, kropp: object) {
    const id = crypto.randomUUID();
    const start = Date.now();
    setFel(null);
    setPagar({ id, fraga: text, svar: '', lage: 'tanker' });
    minns(nyckel, JSON.stringify({ id, plats, start }));
    const andra = (del: Partial<Pagar>) => kvar.current && setPagar((p) => p && { ...p, ...del });
    const avbryt = (message: string) => {
      minns(nyckel, null);
      if (!kvar.current) return;
      setPagar(null);
      setFel(message);
    };

    let skrivet = '';
    let belopp = {};
    let klar = false;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, fraga: text, ...kropp }),
      });
      if (!res.ok || !res.body) {
        const s = (await res.json().catch(() => null)) as { message?: string } | null;
        return avbryt(s?.message ?? 'Frågan gick inte att skicka. Försök igen.');
      }
      for await (const rad of strangrader(res.body)) {
        if (rad.t === 'belopp') {
          belopp = rad.v;
          andra({ belopp });
        } else if (rad.t === 'sok') {
          skrivet = '';
          andra({ svar: '', lage: 'soker' });
        } else if (rad.t === 'text') {
          skrivet += rad.v;
          andra({ svar: skrivet, lage: 'skriver' });
        } else if (rad.t === 'fel') {
          return avbryt(rad.message);
        } else if (rad.t === 'klar') {
          klar = true;
          minns(nyckel, null);
          if (!kvar.current) return;
          setRader((r) => [...(r ?? []), tillRad(id, text, rad, belopp)]);
          setPagar(null);
          if (rad.avkortad) setFel('Tiden tog slut innan hela svaret var skrivet.');
          else if (!rad.sparad) setFel('Svaret gick inte att spara. Det försvinner när du lämnar sidan.');
        }
      }
    } catch {
      // Låst telefon eller tappad täckning. Svaret görs klart på servern.
    }
    if (klar || !kvar.current) return;
    andra({ lage: 'vantar' });
    await vanta(id, start);
  }

  return { rader, setRader, pagar, fel, skicka };
}

/** Strömmen som rader. En rad kan komma delad mitt i ett tecken. */
async function* strangrader(kropp: ReadableStream<Uint8Array>): AsyncGenerator<Strangrad> {
  const lasare = kropp.getReader();
  const kod = new TextDecoder();
  let rest = '';
  for (;;) {
    const { done, value } = await lasare.read();
    rest += kod.decode(value, { stream: !done });
    const delar = rest.split('\n');
    rest = delar.pop() ?? '';
    for (const d of delar) if (d) yield JSON.parse(d) as Strangrad;
    if (done) return;
  }
}
