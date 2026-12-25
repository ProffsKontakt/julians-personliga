'use client';

import { useCallback } from 'react';
import { usePortfolj } from '@/components/marknad/usePortfolj';
import type { Analys } from '@/lib/analys/tolka';
import { agande } from '@/lib/exponering';
import type { Fraga } from '@/lib/marknad/lager';
import { useStore } from '@/lib/store';
import { useStromsvar } from './useStromsvar';

/** Frågorna om ett papper, och svaret som skrivs just nu. */
export function useSamtal(a: Analys) {
  const { ready, marknad } = useStore();
  const { fragor: las, raderaFraga } = marknad;
  const { varden, svar: fondsvar, placerat, andelar } = usePortfolj();
  const { rader, setRader, pagar, forslagTill, fel, skicka } = useStromsvar<Fraga>({
    nyckel: 'jarvis.fraga',
    plats: a.id,
    url: '/api/analys/fraga',
    redo: ready,
    las: useCallback(() => las(a.id), [las, a.id]),
    tillRad: (id, fraga, { svar, bedomning, kallor }, _, trad) => ({
      id, skapad: new Date().toISOString(), papper: a.id, typ: a.typ, namn: a.namn, fraga,
      svar, bedomning, kurs: a.kurs.senast, valuta: a.valuta, kallor, trad: trad ?? id, forslag: null,
    }),
  });

  /** `trad` är tråden en följdfråga hör till. */
  function fraga(text: string, horisont: [number, number], trad?: string) {
    const agd = agande(varden, fondsvar, a);
    return skicka(text, {
      typ: a.typ,
      papper: a.id,
      horisont,
      trad,
      ...andelar(),
      agd: placerat > 0 ? { direkt: agd.direkt / placerat, fonder: agd.fonder / placerat } : {},
    });
  }

  async function radera(id: string): Promise<boolean> {
    try {
      await raderaFraga(id);
      setRader((f) => f && f.filter((r) => r.id !== id));
      return true;
    } catch {
      return false;
    }
  }

  return { fragor: rader, pagar, forslagTill, fel, fraga, radera };
}
