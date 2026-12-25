import type { Bit } from '@/lib/analys/svar';
import { dela } from '@/lib/analys/svar';
import type { Kalla } from '@/lib/types';

/** Modellens svar. Texten ritas som text, aldrig som HTML. */
export default function Svarstext({ svar, kallor }: { svar: string; kallor: Kalla[] }) {
  const rita = (bitar: Bit[]) =>
    bitar.map((b, i) => {
      if (b.typ !== 'kalla') return b.typ === 'fet' ? <strong key={i} className="font-semibold text-white">{b.text}</strong> : b.text;
      const k = kallor[b.nummer - 1];
      return (
        k && (
          <a key={i} href={k.url} target="_blank" rel="noopener noreferrer" title={k.titel} className="ml-0.5 align-super text-[11px] text-[var(--accent)]">
            {b.nummer}
          </a>
        )
      );
    });
  return (
    <div className="space-y-3 text-[15px] leading-relaxed text-white/80">
      {dela(svar).map((s, i) =>
        s.typ === 'lista' ? (
          <ul key={i} className="space-y-1.5">
            {s.rader.map((r, j) => (
              <li key={j} className="flex gap-2">
                <span className="text-[var(--ink-3)]">·</span>
                <span className="min-w-0">{rita(r)}</span>
              </li>
            ))}
          </ul>
        ) : s.typ === 'rubrik' ? (
          <h4 key={i} className="pt-1 text-[15px] font-semibold text-white">{rita(s.bitar)}</h4>
        ) : (
          <p key={i}>{rita(s.bitar)}</p>
        ),
      )}
    </div>
  );
}
