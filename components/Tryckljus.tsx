'use client';

import { useEffect } from 'react';

/** Talar om för glaset var fingret landade. En lyssnare för hela appen; ljuset ritas av `.tryck`. */
export default function Tryckljus() {
  useEffect(() => {
    const tryck = (e: PointerEvent) => {
      const el = e.target instanceof Element ? e.target.closest<HTMLElement>('.tryck, .btn-tron') : null;
      if (!el) return;
      const ruta = el.getBoundingClientRect();
      el.style.setProperty('--tryck-x', `${e.clientX - ruta.left}px`);
      el.style.setProperty('--tryck-y', `${e.clientY - ruta.top}px`);
    };
    // iOS visar :active först när något lyssnar på touchstart.
    const tom = () => {};
    document.addEventListener('pointerdown', tryck, { passive: true });
    document.addEventListener('touchstart', tom, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', tryck);
      document.removeEventListener('touchstart', tom);
    };
  }, []);
  return null;
}
