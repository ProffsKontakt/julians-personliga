'use client';

import { Chip } from '@/components/ui';

/** Ett val bland några få, som en rad brickor. */
export function Val<T extends string | boolean>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: readonly (readonly [T, string])[];
}) {
  return (
    <div role="group" aria-label={label}>
      <span className="micro">{label}</span>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {options.map(([v, text]) => (
          <button key={text} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
            <Chip color={v === value ? 'var(--accent)' : 'var(--ink-3)'}>{text}</Chip>
          </button>
        ))}
      </div>
    </div>
  );
}

export function Falt({
  label,
  value,
  onChange,
  placeholder,
  numerisk = false,
  typ,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  numerisk?: boolean;
  typ?: string;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="micro">{label}</span>
      <input
        type={typ ?? 'text'}
        inputMode={numerisk ? 'decimal' : undefined}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="field px-3.5 py-2.5 text-[16px]"
      />
    </label>
  );
}
