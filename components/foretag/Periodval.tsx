'use client';

import { flyttaManad } from '@/lib/fastakostnader';
import { monthLongLabel } from '@/lib/utils';

const OVRIGA = { '3m': 'Senaste 3 månaderna', alla: 'Hela tiden' } as const;

/**
 * Månaden sidan visar. Pilarna stegar bland månaderna som finns, väljaren
 * hoppar. `ovriga` är sidans val utöver enskilda månader.
 */
export default function Periodval({
  value,
  onChange,
  manader,
  ovriga = [],
}: {
  value: string;
  onChange: (v: string) => void;
  /** Senaste först. */
  manader: string[];
  ovriga?: readonly (keyof typeof OVRIGA)[];
}) {
  const i = manader.indexOf(value);
  const steg = (n: number, text: string, tecken: string) => {
    const mal = i < 0 ? undefined : flyttaManad(value, n);
    const finns = mal !== undefined && manader.includes(mal);
    return (
      <button
        type="button"
        aria-label={text}
        disabled={!finns}
        onClick={() => finns && onChange(mal)}
        className="tryck flex h-11 w-11 items-center justify-center rounded-full text-[20px] text-[var(--accent)] disabled:opacity-25"
      >
        {tecken}
      </button>
    );
  };
  return (
    <div className="flex items-center justify-between gap-1 pt-5 pb-3">
      {steg(-1, 'Månaden före', '‹')}
      <select
        aria-label="Period"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="field min-w-0 flex-1 px-3 py-2.5 text-center text-[16px] font-medium [text-align-last:center]"
      >
        {ovriga.map((o) => (
          <option key={o} value={o}>
            {OVRIGA[o]}
          </option>
        ))}
        {manader.map((m) => (
          <option key={m} value={m}>
            {monthLongLabel(m)}
          </option>
        ))}
      </select>
      {steg(1, 'Månaden efter', '›')}
    </div>
  );
}
