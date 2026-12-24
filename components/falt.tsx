'use client';

import { useRef, type PointerEvent } from 'react';

/** Textfält med etikett, för formulär utan Konstas listor. */
export function Falt({
  label,
  value,
  onChange,
  placeholder,
  numerisk = false,
  typ = 'text',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  numerisk?: boolean;
  typ?: string;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="micro">{label}</span>
      <input
        type={typ}
        inputMode={numerisk ? 'decimal' : undefined}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="field px-3.5 py-2.5 text-[16px]"
      />
    </label>
  );
}

/** Fritext som växer med innehållet. */
export function Textfalt({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="micro">{label}</span>
      <textarea
        rows={5}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="field field-sizing-content max-h-[45vh] min-h-32 resize-none px-3.5 py-2.5 text-[16px] leading-relaxed"
      />
    </label>
  );
}

export function Valj({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="micro">{label}</span>
      <select
        // Annars räknas alternativen in i fältets namn för skärmläsare.
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="field px-3 py-2.5 text-[16px]"
      >
        {options.map(([v, t]) => (
          <option key={v} value={v} className="bg-[#151a21]">
            {t}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Ett spann med två handtag. Fingret tar det handtag som ligger närmast, var
 * det än landar på banan. Fälten under är riktiga reglage, så att tangentbord
 * och skärmläsare fungerar.
 */
export function Reglage({
  label,
  min,
  max,
  value,
  onChange,
  text,
  enhet,
  streck,
}: {
  label: string;
  min: number;
  max: number;
  value: [number, number];
  onChange: (v: [number, number]) => void;
  /** Spannet i klartext. */
  text: string;
  enhet: string;
  /** Tal under banan. Det sista får ett plus. */
  streck: number[];
}) {
  const bana = useRef<HTMLDivElement>(null);
  /** Handtaget som dras. `null` när båda ligger under fingret: då avgör riktningen. */
  const drar = useRef<{ i: 0 | 1 | null; start: number } | null>(null);
  const plats = (v: number) => ((v - min) / (max - min)) * 100;

  const satt = (i: 0 | 1, v: number) => {
    const ny: [number, number] = i === 0 ? [Math.min(v, value[1]), value[1]] : [value[0], Math.max(v, value[0])];
    if (ny[0] !== value[0] || ny[1] !== value[1]) onChange(ny);
  };
  const under = (e: PointerEvent) => {
    const r = bana.current!.getBoundingClientRect();
    const v = Math.round(min + ((e.clientX - r.left) / r.width) * (max - min));
    return Math.min(max, Math.max(min, v));
  };

  function ner(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const v = under(e);
    const [a, b] = [Math.abs(v - value[0]), Math.abs(v - value[1])];
    const i = a < b ? 0 : b < a ? 1 : value[0] === value[1] && v === value[0] ? null : v < value[0] ? 0 : 1;
    drar.current = { i, start: v };
    if (i !== null) satt(i, v);
  }
  function dra(e: PointerEvent) {
    const d = drar.current;
    if (!d) return;
    const v = under(e);
    if (d.i === null) {
      if (v === d.start) return;
      d.i = v < d.start ? 0 : 1;
    }
    satt(d.i, v);
  }
  const slapp = () => {
    drar.current = null;
  };

  return (
    <div role="group" aria-label={label}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="micro">{label}</span>
        <output className="tnum text-[16px] font-medium text-[var(--ink)]">{text}</output>
      </div>
      <div className="reglage" onPointerDown={ner} onPointerMove={dra} onPointerUp={slapp} onPointerCancel={slapp}>
        <div ref={bana} className="reglage-bana">
          <span className="reglage-fyll" style={{ left: `${plats(value[0])}%`, right: `${100 - plats(value[1])}%` }} />
          {([0, 1] as const).map((i) => (
            <span key={i} className="reglage-plats" style={{ left: `${plats(value[i])}%` }}>
              <input
                type="range"
                aria-label={i === 0 ? 'Tidigast' : 'Senast'}
                aria-valuetext={`${value[i]} ${enhet}${value[i] === max ? ' eller mer' : ''}`}
                min={min}
                max={max}
                value={value[i]}
                onChange={(e) => satt(i, Number(e.target.value))}
              />
              <span className="reglage-knopp" />
            </span>
          ))}
        </div>
      </div>
      <div className="relative mx-[14px] h-4 text-[12px] text-[var(--ink-3)]" aria-hidden>
        {streck.map((s) => (
          <span key={s} className="tnum absolute -translate-x-1/2" style={{ left: `${plats(s)}%` }}>
            {s === max ? `${s}+` : s}
          </span>
        ))}
      </div>
    </div>
  );
}
