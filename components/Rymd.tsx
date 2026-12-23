'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Lage, Motor } from '@/lib/karna/motor';
import { arAktiv, FLIKAR } from './flikar';

const FARG = { bla: [110 / 255, 226 / 255, 1], rod: [1, 90 / 255, 45 / 255] } as const;
const FORM = { '/': 'klot', '/foretag': 'torn', '/kapital': 'mynt', '/kvitton': 'kvitto', '/kraft': 'hantel' } as const;

const flikNr = (vag: string) => FLIKAR.findIndex((f) => arAktiv(f.href, vag));

function lageFor(vag: string): Lage {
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

  // Före första målningen: talar om för CSS:en åt vilket håll sidan ska fällas in.
  useLayoutEffect(() => {
    const fran = vagRef.current;
    if (fran === vag) return;
    vagRef.current = vag;
    // Undersidor delar skal och form med sin flik: då är det inget byte.
    if (flikNr(vag) === flikNr(fran)) return;
    document.documentElement.dataset.byte = flikNr(vag) >= flikNr(fran) ? 'fram' : 'bak';
    motor.current?.byt(lageFor(vag));
  }, [vag]);

  useEffect(() => {
    const el = canvas.current!;
    const rorelse = matchMedia('(prefers-reduced-motion: reduce)');
    let borta = false;

    const starta = async () => {
      const { starta } = await import('@/lib/karna/motor');
      if (borta) return;
      motor.current?.stang();
      motor.current = null;
      try {
        motor.current = starta(el, lageFor(vagRef.current), rorelse.matches);
        document.documentElement.dataset.rymd = '';
      } catch {
        // Utan WebGL2 står den stilla bakgrunden i .ambient kvar.
        delete document.documentElement.dataset.rymd;
      }
    };
    // iOS kastar grafiken när appen legat i bakgrunden och ger tillbaka den sedan.
    const tappad = (e: Event) => {
      e.preventDefault();
      motor.current?.stang();
      motor.current = null;
      delete document.documentElement.dataset.rymd;
    };
    const igen = () => void starta();

    el.addEventListener('webglcontextlost', tappad);
    el.addEventListener('webglcontextrestored', igen);
    rorelse.addEventListener('change', igen);
    // Safari saknar requestIdleCallback.
    const id = setTimeout(igen, 120);
    return () => {
      borta = true;
      clearTimeout(id);
      el.removeEventListener('webglcontextlost', tappad);
      el.removeEventListener('webglcontextrestored', igen);
      rorelse.removeEventListener('change', igen);
      motor.current?.stang();
      motor.current = null;
    };
  }, []);

  return <canvas ref={canvas} className="rymd" aria-hidden="true" />;
}
