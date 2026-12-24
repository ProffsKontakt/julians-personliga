'use client';

import { useEffect } from 'react';

const KORT = '.page-pad .pane';

/**
 * Reser korten när de kommer in i bild och tänder diagrammen i dem. Själva
 * rörelsen ligger i globals.css, på `.pane[data-in]`.
 *
 * Det här var rullstyrd CSS. Den finns inte på iPhone före iOS 26, och där hände
 * då ingenting. Nu bestämmer observatören bara när, så att alla får samma sak.
 * Ett kort är fullt synligt tills det märks: stannar skriptet syns allt ändå.
 */
export default function Infallning() {
  useEffect(() => {
    const vakter = new Map<Element | null, IntersectionObserver>();
    const sedda = new WeakSet<Element>();

    const in_ = (kort: HTMLElement[]) =>
      kort.forEach((el, i) => {
        el.style.setProperty('--n', String(Math.min(i, 7)));
        el.dataset.in = '';
      });

    function vakta(el: HTMLElement) {
      // Marginalen räknas bara mot den ruta som rullar, så den måste vara rot.
      const rot = el.closest('.k-page');
      let vakt = vakter.get(rot);
      if (!vakt) {
        vakt = new IntersectionObserver(
          (poster, v) => {
            const nya = poster.filter((p) => p.isIntersecting).map((p) => p.target as HTMLElement);
            for (const k of nya) v.unobserve(k);
            in_(nya);
          },
          { root: rot, rootMargin: '0px 0px 40px' },
        );
        vakter.set(rot, vakt);
      }
      vakt.observe(el);
    }

    function hitta(rorelse: boolean) {
      const synliga: HTMLElement[] = [];
      for (const el of document.querySelectorAll<HTMLElement>(KORT)) {
        if (sedda.has(el)) continue;
        sedda.add(el);
        const ruta = el.getBoundingClientRect();
        // Observatören svarar först efter att bilden ritats, och då hade ett nytt
        // kort blinkat till. Det som redan ligger i bild märks därför direkt.
        if (ruta.height > 0 && ruta.top < innerHeight && ruta.bottom > 0) synliga.push(el);
        else vakta(el);
      }
      if (rorelse) in_(synliga);
    }

    // Det som syns när appen öppnas står still: siffrorna ska gå att läsa direkt.
    hitta(false);
    const nytt = new MutationObserver((andringar) => {
      if (!andringar.some((a) => a.addedNodes.length > 0)) return;
      for (const [rot, vakt] of vakter) {
        if (rot?.isConnected === false) {
          vakt.disconnect();
          vakter.delete(rot);
        }
      }
      hitta(true);
    });
    nytt.observe(document.body, { childList: true, subtree: true });
    return () => {
      nytt.disconnect();
      for (const vakt of vakter.values()) vakt.disconnect();
    };
  }, []);
  return null;
}
