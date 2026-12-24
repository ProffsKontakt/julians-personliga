import type { Kalla } from '@/lib/types';

/** Adressen utan www, eller hela texten om den inte går att läsa. */
export function doman(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Källorna till ett påstående, på en rad. `nummer` räknar från ett i `kallor`. */
export function Hanvisning({ nummer, kallor }: { nummer: number[]; kallor: Kalla[] }) {
  const mina = nummer.flatMap((n) => (kallor[n - 1] ? [kallor[n - 1]] : []));
  if (mina.length === 0) return null;
  return (
    <p className="flex flex-wrap gap-x-3 text-[12px]">
      {mina.map((k) => (
        <a
          key={k.url}
          href={k.url}
          target="_blank"
          rel="noopener noreferrer"
          title={k.titel}
          className="py-1 text-[var(--accent)]"
        >
          {doman(k.url)}
        </a>
      ))}
    </p>
  );
}
