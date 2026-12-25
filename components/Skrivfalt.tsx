'use client';

/** Fältet och knappen man skriver en fråga med. Växer med texten. */
export default function Skrivfalt({
  etikett,
  text,
  setText,
  hogst,
  upptagen,
  onSkicka,
}: {
  etikett: string;
  text: string;
  setText: (v: string) => void;
  hogst: number;
  upptagen: boolean;
  onSkicka: () => void;
}) {
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSkicka();
      }}
    >
      <textarea
        rows={1}
        aria-label={etikett}
        placeholder={etikett}
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, hogst))}
        onKeyDown={(e) => {
          // På telefonen är retur en ny rad. isComposing: retur väljer ett ordförslag.
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || !matchMedia('(pointer: fine)').matches) return;
          e.preventDefault();
          onSkicka();
        }}
        className="field field-sizing-content max-h-40 min-h-11 flex-1 resize-none !rounded-[22px] px-4 py-2.5 text-[16px] leading-snug"
      />
      <button
        type="submit"
        disabled={upptagen || !text.trim()}
        aria-label="Skicka"
        className="tryck relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[#07090c] transition-opacity disabled:opacity-30"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
        </svg>
      </button>
    </form>
  );
}
