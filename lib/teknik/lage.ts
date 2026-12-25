import { fallet } from './provning.ts';
import { installt, verktyget, type Ljus } from './verktyg.ts';

const tal = (v: number, d = 1) => v.toLocaleString('sv-SE', { maximumFractionDigits: d });
/** De 252 senaste dagarna är ungefär ett börsår. */
const AR = 252;

/**
 * Läget i grafen i ord, med samma verktyg som den som tittar ser. Dagsstaplar, äldst först.
 * Ett verktyg som historiken inte räcker till utelämnas. Kryptokurser får aldrig in här: deras
 * villkor tillåter inte att en modell behåller dem.
 */
export function teknikrader(l: Ljus[]): string[] {
  if (l.length < 60) return [];
  const nu = l[l.length - 1];
  const senast = (id: string, linje: string, p: Record<string, number> = {}) => {
    const v = verktyget(id)!;
    return v.rakna(l, installt(v, p))[linje].at(-1) ?? null;
  };
  const rad = (v: number | null, f: (v: number) => string) => (v === null ? [] : [`- ${f(v)}`]);
  const mot = (n: number) => rad(senast('sma', 'v', { n }), (v) => `Mot snittet av ${n} dagar: ${tal((nu.c / v - 1) * 100)} %`);
  const ar = l.slice(-AR);
  const spann = ar.some((x) => x.h !== x.l);
  return [
    ...mot(50),
    ...mot(200),
    ...[20, 120].flatMap((n) => rad(senast('roc', 'v', { n }), (v) => `Utveckling ${n} dagar: ${tal(v)} %`)),
    ...rad(senast('rsi', 'v'), (v) => `RSI 14: ${tal(v, 0)}`),
    ...(spann ? rad(senast('adx', 'v'), (v) => `ADX 14, trendens styrka: ${tal(v, 0)}`) : []),
    ...(spann ? rad(senast('atr', 'v'), (v) => `Normal rörelse på en dag (ATR 14): ${tal((v / nu.c) * 100)} % av kursen`) : []),
    `- Från högsta stängningen på ${ar.length} dagar: ${tal((nu.c / Math.max(...ar.map((x) => x.c)) - 1) * 100)} %`,
    `- Största fallet på ${ar.length} dagar: ${tal(fallet(ar.map((x) => x.c)))} %`,
  ];
}
