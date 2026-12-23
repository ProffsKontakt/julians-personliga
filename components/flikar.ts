import { IconBriefcase, IconChart, IconDumbbell, IconHome, IconReceipt } from './icons';

/**
 * Navigationen.
 *
 * `tron` avgör skärmens accentfärg. I filmen äger varje rutnät exakt en färg
 * — Flynns blå, Dillingers röda — och det är den regeln som gör bilderna
 * läsbara trots att nästan allt är svart. Här betyder cyan det som byggs upp
 * och rött det som förbrukas.
 */
export const FLIKAR = [
  { href: '/', label: 'Hem', Icon: IconHome, tron: 'bla' },
  { href: '/foretag', label: 'Företag', Icon: IconBriefcase, tron: 'bla' },
  { href: '/kapital', label: 'Kapital', Icon: IconChart, tron: 'bla' },
  { href: '/kvitton', label: 'Kvitton', Icon: IconReceipt, tron: 'rod' },
  { href: '/kraft', label: 'Kraft', Icon: IconDumbbell, tron: 'rod' },
] as const;

export type TronAccent = 'bla' | 'rod';

export function arAktiv(href: string, pathname: string): boolean {
  return href === '/' ? pathname === '/' : pathname.startsWith(href);
}
