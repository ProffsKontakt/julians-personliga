import { num } from '@/lib/utils';

/** Fler decimaler ju mindre talet är: en kurs på 0,00001 får inte bli noll. */
export const kurstext = (v: number): string => {
  const a = Math.abs(v);
  return a >= 1e6 ? `${num(v / 1e6, 1)} mn` : num(v, a >= 10_000 ? 0 : a >= 1 ? 2 : a === 0 ? 0 : Math.min(10, 3 - Math.floor(Math.log10(a))));
};
