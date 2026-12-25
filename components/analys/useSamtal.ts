'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePortfolj } from '@/components/marknad/usePortfolj';
import type { Strangrad } from '@/lib/analys/svar';
import type { Analys } from '@/lib/analys/tolka';
import { agande } from '@/lib/exponering';
import type { Fraga } from '@/lib/marknad/lager';
import { useStore } from '@/lib/store';

/** Vilken fråga som väntar på svar, om sidan lämnas medan det skrivs. */
const NYCKEL = 'jarvis.fraga';
/** Servern ger upp före det här. */
const LANGST = 5 * 60_000;
const PAUS = 4_000;

export interface Pagar {
  id: string;
  /** `null` när sidan öppnats på nytt: frågan står inte i telefonen. */
  fraga: string | null;
  svar: string;
  lage: 'tanker' | 'soker' | 'skriver' | 'vantar';
}

const minns = (v: string | null) => {
  try {
    if (v) window.localStorage.setItem(NYCKEL, v);
    else window.localStorage.removeItem(NYCKEL);
  } catch {
    /* privat läge */
  }
};
function minne(): { id: string; papper: string; start: number } | null {
  try {
    return JSON.parse(window.localStorage.getItem(NYCKEL) ?? 'null');
  } catch {
    return null;
  }
}

/** Frågorna om ett papper, och svaret som skrivs just nu. */
export function useSamtal(a: Analys) {
  const { ready, marknad } = useStore();
  const { fragor: las, raderaFraga } = marknad;
  const { varden, svar: fondsvar, placerat, andelar } = usePortfolj();
  const [fragor, setFragor] = useState<Fraga[] | null>(null);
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
    const rader = await las(a.id);
    if (kvar.current) setFragor(rader);
    return rader;
  }, [las, a.id]);

  /** Strömmen bröts, men servern skriver klart. Titta tills svaret ligger där. */
  const vanta = useCallback(
    async (id: string, start: number) => {
      while (kvar.current && Date.now() - start < LANGST) {
        const rader = await lasOm().catch(() => null);
        if (rader?.some((r) => r.id === id)) {
          minns(null);
          if (kvar.current) setPagar(null);
          return;
        }
        await new Promise((klar) => setTimeout(klar, PAUS));
      }
      if (!kvar.current) return;
      minns(null);
      setPagar(null);
      setFel('Svaret blev aldrig klart. Ställ frågan igen.');
    },
    [lasOm],
  );

  useEffect(() => {
    if (!ready) return;
    void lasOm()
      .then((rader) => {
        const m = minne();
        if (!m || m.papper !== a.id) return;
        if (rader.some((r) => r.id === m.id) || Date.now() - m.start > LANGST) return minns(null);
        setPagar({ id: m.id, fraga: null, svar: '', lage: 'vantar' });
        void vanta(m.id, m.start);
      })
      .catch((e) => kvar.current && setFel(e instanceof Error ? e.message : 'Frågorna gick inte att läsa.'));
  }, [ready, lasOm, vanta, a.id]);

  async function fraga(text: string, horisont: [number, number]) {
    const id = crypto.randomUUID();
    const start = Date.now();
    const agd = agande(varden, fondsvar, a);
    setFel(null);
    setPagar({ id, fraga: text, svar: '', lage: 'tanker' });
    minns(JSON.stringify({ id, papper: a.id, start }));
    const andra = (del: Partial<Pagar>) => kvar.current && setPagar((p) => p && { ...p, ...del });
    const avbryt = (message: string) => {
      minns(null);
      if (!kvar.current) return;
      setPagar(null);
      setFel(message);
    };

    let skrivet = '';
    let klar = false;
    try {
      const res = await fetch('/api/analys/fraga', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          typ: a.typ,
          papper: a.id,
          fraga: text,
          horisont,
          ...andelar(),
          agd: placerat > 0 ? { direkt: agd.direkt / placerat, fonder: agd.fonder / placerat } : {},
        }),
      });
      if (!res.ok || !res.body) {
        const s = (await res.json().catch(() => null)) as { message?: string } | null;
        return avbryt(s?.message ?? 'Frågan gick inte att skicka. Försök igen.');
      }
      for await (const rad of rader(res.body)) {
        if (rad.t === 'sok') {
          skrivet = '';
          andra({ svar: '', lage: 'soker' });
        } else if (rad.t === 'text') {
          skrivet += rad.v;
          andra({ svar: skrivet, lage: 'skriver' });
        } else if (rad.t === 'fel') {
          return avbryt(rad.message);
        } else if (rad.t === 'klar') {
          klar = true;
          minns(null);
          if (!kvar.current) return;
          setFragor((f) => [
            ...(f ?? []),
            {
              id, skapad: new Date().toISOString(), papper: a.id, typ: a.typ, namn: a.namn, fraga: text,
              svar: rad.svar, bedomning: rad.bedomning, kurs: a.kurs.senast, valuta: a.valuta, kallor: rad.kallor,
            },
          ]);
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

  async function radera(id: string): Promise<boolean> {
    try {
      await raderaFraga(id);
      setFragor((f) => f && f.filter((r) => r.id !== id));
      return true;
    } catch {
      return false;
    }
  }

  return { fragor, pagar, fel, fraga, radera };
}

/** Strömmen som rader. En rad kan komma delad mitt i ett tecken. */
async function* rader(kropp: ReadableStream<Uint8Array>): AsyncGenerator<Strangrad> {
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

