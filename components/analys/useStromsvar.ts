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
function minns(nyckel: string, v: { id: string; plats: string; start: number }) {
  try {
    window.localStorage.setItem(nyckel, JSON.stringify(v));
  } catch {
    /* privat läge */
  }
}
/** Bara om det är den här frågan som väntar. En senare kan ha tagit platsen. */
function glom(nyckel: string, id: string) {
  try {
    if (vantande(nyckel)?.id === id) window.localStorage.removeItem(nyckel);
  } catch {
    /* privat läge */
  }
}
export function vantande(nyckel: string): { id: string; plats: string; start: number } | null {
  try {
    const m = JSON.parse(window.localStorage.getItem(nyckel) ?? 'null');
    return m && Date.now() - m.start < LANGST ? m : null;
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
  vidKlar,
}: {
  nyckel: string;
  /** Skiljer samtal med samma nyckel åt. Byts den visas det andra samtalet. */
  plats: string;
  url: string;
  /** Blir den sann på nytt läses samtalet om. */
  redo: boolean;
  /** Det sparade samtalet, äldst först. Måste vara stabil mellan renderingar. */
  las: () => Promise<R[]>;
  tillRad: (id: string, fraga: string, klar: Klar, belopp: Record<string, number>) => R;
  /** Ett svar är sparat, även om man hunnit byta samtal. Måste vara stabil. */
  vidKlar?: () => void;
}) {
  const [rader, setRader] = useState<R[] | null>(null);
  const [pagar, setPagar] = useState<Pagar | null>(null);
  const [fel, setFel] = useState<string | null>(null);
  const kvar = useRef(true);
  const nu = useRef(plats);
  /** Frågan som den här sidan själv väntar på, så att den aldrig bevakas två gånger. */
  const egen = useRef<{ id: string; fraga: string | null } | null>(null);
  useEffect(() => {
    kvar.current = true;
    return () => {
      kvar.current = false;
    };
  }, []);

  // Ett svar som blir klart efter att man bytt samtal sparas, men visas inte i det nya.
  const galler = useCallback(() => kvar.current && nu.current === plats, [plats]);
  useEffect(() => {
    if (nu.current === plats) return;
    nu.current = plats;
    setRader(null);
    setPagar(null);
    setFel(null);
  }, [plats]);

  const lasOm = useCallback(async () => {
    const r = await las();
    if (galler()) setRader(r);
    return r;
  }, [las, galler]);

  /** Strömmen bröts, men servern skriver klart. Titta tills svaret ligger där. */
  const vanta = useCallback(
    async (id: string, start: number) => {
      while (galler() && Date.now() - start < LANGST) {
        const r = await lasOm().catch(() => null);
        if (r?.some((x) => x.id === id)) {
          glom(nyckel, id);
          vidKlar?.();
          if (galler()) setPagar(null);
          return;
        }
        await new Promise((klar) => setTimeout(klar, PAUS));
      }
      if (!galler()) return;
      glom(nyckel, id);
      setPagar(null);
      setFel('Svaret blev aldrig klart. Ställ frågan igen.');
    },
    [lasOm, nyckel, galler, vidKlar],
  );

  useEffect(() => {
    if (!redo) return;
    void lasOm()
      .then((r) => {
        const m = vantande(nyckel);
        if (!m || m.plats !== plats || !galler()) return;
        if (r.some((x) => x.id === m.id)) return glom(nyckel, m.id);
        const redan = egen.current?.id === m.id ? egen.current : null;
        setPagar((p) => p ?? { id: m.id, fraga: redan?.fraga ?? null, svar: '', lage: 'vantar' });
        if (redan) return;
        egen.current = { id: m.id, fraga: null };
        void vanta(m.id, m.start);
      })
      .catch((e) => galler() && setFel(e instanceof Error ? e.message : 'Frågorna gick inte att läsa.'));
  }, [redo, lasOm, vanta, nyckel, plats, galler]);

  async function skicka(text: string, kropp: object) {
    const id = crypto.randomUUID();
    const start = Date.now();
    setFel(null);
    setPagar({ id, fraga: text, svar: '', lage: 'tanker' });
    minns(nyckel, { id, plats, start });
    egen.current = { id, fraga: text };
    const andra = (del: Partial<Pagar>) => galler() && setPagar((p) => p && { ...p, ...del });
    const avbryt = (message: string) => {
      glom(nyckel, id);
      if (!galler()) return;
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
          glom(nyckel, id);
          vidKlar?.();
          if (!galler()) return;
          setRader((r) => [...(r ?? []).filter((x) => x.id !== id), tillRad(id, text, rad, belopp)]);
          setPagar(null);
          if (rad.avkortad) setFel('Tiden tog slut innan hela svaret var skrivet.');
          else if (!rad.sparad) setFel('Svaret gick inte att spara. Det försvinner när du lämnar sidan.');
        }
      }
    } catch {
      // Låst telefon eller tappad täckning. Svaret görs klart på servern.
    }
    if (klar || !galler()) return;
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
