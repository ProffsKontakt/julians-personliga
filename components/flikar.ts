import { IconBriefcase, IconChart, IconDumbbell, IconHome, IconReceipt } from './icons';

/**
 * Navigationen.
 *
 * `tron` avgör skärmens accentfärg. I filmen äger varje rutnät exakt en färg, och det
 * är den regeln som gör bilderna läsbara trots att nästan allt är svart. Här är bolaget
 * blått, de egna pengarna gröna, kvittona lila och träningen röd.
 */
export const FLIKAR = [
  { href: '/', label: 'Hem', Icon: IconHome, tron: 'bla' },
  { href: '/foretag', label: 'Företag', Icon: IconBriefcase, tron: 'bla' },
  { href: '/kapital', label: 'Kapital', Icon: IconChart, tron: 'gron' },
  { href: '/kvitton', label: 'Kvitton', Icon: IconReceipt, tron: 'lila' },
  { href: '/kraft', label: 'Kraft', Icon: IconDumbbell, tron: 'rod' },
] as const;

export type TronAccent = 'bla' | 'gron' | 'lila' | 'rod';

export function arAktiv(href: string, pathname: string): boolean {
  return href === '/' ? pathname === '/' : pathname.startsWith(href);
}
