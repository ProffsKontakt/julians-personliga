'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Glider in från höger och fyller hela höjden. På telefonen täcker den skärmen.
 *
 * Stängs med krysset, Escape, ett tryck utanför eller ett svep åt höger.
 * Innehållet får inte försvinna i samma stund som `opened` blir falskt: det
 * ska synas medan panelen glider ut. Skicka därför med det senast visade.
 */
export default function Sidopanel({
  opened,
  onClose,
  etikett,
  children,
}: {
  opened: boolean;
  onClose: () => void;
  etikett: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const el = ref.current!;
    if (opened) {
      delete el.dataset.stanger;
      if (!el.open) {
        el.showModal();
        el.scrollTop = 0;
      }
      return;
    }
    if (!el.open) return;
    el.dataset.stanger = '';
    // Tiden är satt i stället för animationend: den uteblir om appen göms mitt i.
    const id = setTimeout(() => {
      el.close();
      delete el.dataset.stanger;
    }, 260);
    return () => clearTimeout(id);
  }, [opened]);

  return (
    <dialog
      ref={ref}
      aria-label={etikett}
      className="sidopanel"
      onCancel={(e) => {
        // En ruta inuti (papperskorgen) skickar också cancel uppåt.
        if (e.target !== ref.current) return;
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        // Utanför: trycket landar på själva dialogen men till vänster om den.
        if (e.target === ref.current && e.clientX < ref.current.getBoundingClientRect().left) onClose();
      }}
      onTouchStart={(e) => (start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
      onTouchEnd={(e) => {
        if (!start.current) return;
        const dx = e.changedTouches[0].clientX - start.current.x;
        const dy = Math.abs(e.changedTouches[0].clientY - start.current.y);
        start.current = null;
        if (dx > 80 && dx > dy * 2) onClose();
      }}
    >
      <div className="px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            aria-label="Stäng"
            className="tryck -mr-2 flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-2)]"
          >
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
