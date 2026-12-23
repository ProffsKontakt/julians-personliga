'use client';

import { Button } from 'konsta/react';
import { useRef, useState } from 'react';
import { useStore } from '@/lib/store';
import { IconTrash, IconWarning } from './icons';

/**
 * Felruta för formulär och ark. Skalets banner ligger bakom ett öppet ark,
 * så ett misslyckat sparande måste synas i arket också.
 */
export function SparFel({ className = 'mt-4' }: { className?: string }) {
  const { error } = useStore();
  if (!error) return null;
  return (
    <div
      role="alert"
      className={`flex items-start gap-2 rounded-2xl border border-[#ff6b4a]/30 bg-[#ff6b4a]/10 p-3 ${className}`}
    >
      <IconWarning className="w-5 h-5 shrink-0 text-[#ff6b4a]" />
      <p className="text-[13px] leading-relaxed text-white/80">
        Inte sparat. {error}
      </p>
    </div>
  );
}

/** Säger varför Spara är avstängd. En grå knapp utan skäl är en återvändsgränd. */
export function Hinder({ text }: { text: string | null }) {
  if (!text) return null;
  return <p className="mt-4 text-[13px] leading-relaxed text-[var(--ink-2)]">{text}</p>;
}

/**
 * Papperskorg med bekräftelse.
 *
 * Ett äkta <dialog> i webbläsarens topplager: det kan inte hamna under
 * tabbaren, fokus stannar i rutan och Escape avbryter. Det ligger kvar i
 * trädet och ärver därför skärmens accent.
 */
export function RaderaKnapp({
  etikett,
  fraga,
  onRadera,
  efter = 'Det går inte att ångra.',
  className = 'px-3 py-4',
}: {
  /** Skärmläsartext på papperskorgen, t.ex. "Ta bort Laddstolpar". */
  etikett: string;
  /** Vad som försvinner, i klartext. */
  fraga: string;
  /** Ska ge `false` när raderingen misslyckades. */
  onRadera: () => Promise<boolean>;
  /** Vad som gäller efteråt. */
  efter?: string;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [arbetar, setArbetar] = useState(false);
  const [misslyckades, setMisslyckades] = useState(false);
  const { error } = useStore();

  async function radera() {
    setArbetar(true);
    setMisslyckades(false);
    const ok = await onRadera();
    setArbetar(false);
    if (ok) dialog.current?.close();
    else setMisslyckades(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setMisslyckades(false);
          dialog.current?.showModal();
        }}
        className={`${className} text-[var(--ink-3)] active:text-[#ff6b4a]`}
        aria-label={etikett}
      >
        <IconTrash className="w-5 h-5" />
      </button>

      <dialog ref={dialog} aria-label={etikett} className="bekrafta">
        <p className="text-[17px] font-semibold text-white">Ta bort?</p>
        <p className="mt-1.5 text-[14px] leading-relaxed text-[var(--ink-2)]">
          {fraga} {efter}
        </p>
        {misslyckades && (
          <p role="alert" className="mt-3 text-[13px] leading-relaxed text-[#ff6b4a]">
            Inget togs bort. {error}
          </p>
        )}
        <div className="mt-5 flex gap-2">
          <Button rounded outline onClick={() => dialog.current?.close()} className="flex-1">
            Avbryt
          </Button>
          <Button rounded onClick={() => void radera()} disabled={arbetar} className="flex-1">
            {arbetar ? 'Tar bort…' : 'Ta bort'}
          </Button>
        </div>
      </dialog>
    </>
  );
}
