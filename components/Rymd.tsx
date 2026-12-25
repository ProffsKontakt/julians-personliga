'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Lage, Motor } from '@/lib/karna/motor';
import { fragaOmLutning, lasLutning, lasRorelse, vidAndrad } from '@/lib/rorelse';
import { arAktiv, FLIKAR } from './flikar';

/** Samma som --accent i globals.css. */
const FARG = {
  bla: [92 / 255, 184 / 255, 255 / 255],
  gron: [69 / 255, 224 / 255, 143 / 255],
  lila: [189 / 255, 140 / 255, 255 / 255],
  rod: [255 / 255, 82 / 255, 87 / 255],
} as const;
const FORM = { '/': 'klot', '/foretag': 'torn', '/kapital': 'mynt', '/kvitton': 'kvitto', '/kraft': 'hantel' } as const;
/** Öppnas från Hem men har ingen flik. De räknas som egna sidbyten. */
const TANKAR = '/tankar';
const UTAN_FLIK = [TANKAR, '/samtal'];

/** Undersidorna i den ordning deras flikar ligger. */
const UNDERSIDOR = ['/foretag', '/foretag/mal', '/foretag/affarer', '/foretag/analys', '/foretag/kostnader'];

const flikNr = (vag: string) => FLIKAR.findIndex((f) => arAktiv(f.href, vag));

function lageFor(vag: string): Lage {
  if (vag === TANKAR) return { form: 'lampa', farg: FARG.bla };
  const flik = FLIKAR[flikNr(vag)] ?? FLIKAR[0];
  return { form: FORM[flik.href], farg: FARG[flik.tron] };
}

/**
 * Det levande rummet bakom appen. Ligger i layouten, utanför sidorna, så att
 * kärnan kan flyga och byta form mellan dem i stället för att börja om.
 *
 * Motorn hämtas först när sidan är klar och ledig: siffrorna går före.
 */
export default function Rymd() {
  const vag = usePathname();
  const canvas = useRef<HTMLCanvasElement>(null);
  const motor = useRef<Motor | null>(null);
  const vagRef = useRef(vag);
  // Ny duk när grafiken gått förlorad för gott.
  const [duk, setDuk] = useState(0);

  // Före första målningen: talar om för CSS:en åt vilket håll sidan ska fällas in.
  useLayoutEffect(() => {
    const fran = vagRef.current;
    if (fran === vag) return;
    vagRef.current = vag;
    const samma = flikNr(vag) === flikNr(fran);
    const steg = samma ? UNDERSIDOR.indexOf(vag) - UNDERSIDOR.indexOf(fran) : flikNr(vag) - flikNr(fran);
    // Från Hem går man in på tankeboarden, och därifrån går man alltid ut igen.
    const fram = UTAN_FLIK.includes(vag) || (!UTAN_FLIK.includes(fran) && steg >= 0);
    document.documentElement.dataset.hall = fram ? 'fram' : 'bak';
    // Undersidor delar skal och form med sin flik. Då rör sig bara korten.
    if (samma) return;
    document.documentElement.dataset.byte = '';
    motor.current?.byt(lageFor(vag));
  }, [vag]);

  useEffect(() => {
    const el = canvas.current!;
    const rorelse = matchMedia('(prefers-reduced-motion: reduce)');
    // Minska rörelse gäller bara den som valt att följa enheten, se lib/rorelse.ts.
    const lugn = () => lasRorelse() === 'enhet' && rorelse.matches;
    let borta = false;

    const starta = async () => {
      const { starta } = await import('@/lib/karna/motor');
      if (borta) return;
      motor.current?.stang();
      motor.current = null;
      try {
        motor.current = starta(el, lageFor(vagRef.current), {
          stilla: lugn(),
          lutning: lasLutning(),
          vidSparsam: () => {
            document.documentElement.dataset.rymd = 'sparsam';
          },
        });
        document.documentElement.dataset.rymd = lugn() ? 'stilla' : '';
      } catch {
        // Utan WebGL2 står den stilla bakgrunden i .ambient kvar.
        delete document.documentElement.dataset.rymd;
      }
    };
    // iOS kastar grafiken när appen legat i bakgrunden. Oftast ger den tillbaka
    // den, men inte alltid: då behövs en ny duk, annars är rummet borta tills
    // appen laddas om.
    let tappat = false;
    let vantan: ReturnType<typeof setTimeout>;
    const nyDuk = () => {
      clearTimeout(vantan);
      if (tappat && !document.hidden) vantan = setTimeout(() => setDuk((n) => n + 1), 1000);
    };
    const tappad = (e: Event) => {
      e.preventDefault();
      motor.current?.stang();
      motor.current = null;
      delete document.documentElement.dataset.rymd;
      tappat = true;
      nyDuk();
    };
    const igen = () => {
      tappat = false;
      clearTimeout(vantan);
      void starta();
    };

    el.addEventListener('webglcontextlost', tappad);
    el.addEventListener('webglcontextrestored', igen);
    rorelse.addEventListener('change', igen);
    const sluta = vidAndrad(igen);
    // iPhone glömmer lovet när appen stängs, och ger det bara på ett tryck.
    const fraga = () => lasLutning() && void fragaOmLutning();
    document.addEventListener('click', fraga, { once: true });
    document.addEventListener('visibilitychange', nyDuk);
    // Safari saknar requestIdleCallback.
    const id = setTimeout(igen, 120);
    return () => {
      borta = true;
      clearTimeout(id);
      clearTimeout(vantan);
      document.removeEventListener('visibilitychange', nyDuk);
      el.removeEventListener('webglcontextlost', tappad);
      el.removeEventListener('webglcontextrestored', igen);
      rorelse.removeEventListener('change', igen);
      sluta();
      document.removeEventListener('click', fraga);
      motor.current?.stang();
      motor.current = null;
    };
  }, [duk]);

  return <canvas key={duk} ref={canvas} className="rymd" aria-hidden="true" />;
}
