'use client';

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
