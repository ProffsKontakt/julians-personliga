import type { ParsedReceipt } from './receipt-schema';
import { talTillText, tolkaTal } from './tal.ts';
import type { FoodCategory, Receipt, ReceiptItem, Unit } from './types';

/** En varurad medan den redigeras. Talen är text tills raden sparas. */
export interface Radutkast {
  id: string;
  raw: string;
  name: string;
  brand?: string;
  category: FoodCategory;
  quantity: string;
  unit: Unit;
  weight: string;
  volume: string;
  price: string;
  discount?: number;
  /** Saknas när en människa skrivit eller granskat raden. */
  confidence?: number;
}

export interface Kvittoutkast {
  id: string;
  store: string;
  purchasedAt: string;
  total: string;
  source: Receipt['source'];
  imageKey?: string;
  note?: string;
  createdAt: string;
  rader: Radutkast[];
}

const text = (n: number | null | undefined) => (typeof n === 'number' ? talTillText(n) : '');

export function tomRad(id: string): Radutkast {
  return {
    id, raw: '', name: '', category: 'ovrigt', quantity: '1', unit: 'st', weight: '', volume: '', price: '',
  };
}

export function tomtKvitto(id: string, idag: string, imageKey?: string): Kvittoutkast {
  return {
    id,
    store: '',
    purchasedAt: idag,
    total: '',
    source: 'manuell',
    imageKey,
    createdAt: new Date().toISOString(),
    rader: [],
  };
}

export function franKvitto(r: Receipt): Kvittoutkast {
  return {
    ...r,
    total: talTillText(r.total),
    rader: r.items.map((i) => ({
      ...i,
      quantity: text(i.quantity),
      weight: text(i.weightGrams),
      volume: text(i.volumeMl),
      price: text(i.totalPrice),
    })),
  };
}

/**
 * Modellens tolkning som utkast. Saknat datum och saknad butik lämnas tomma:
 * dagens datum hade sett läst ut och hamnat i fel månad utan att någon märkt det.
 */
export function franTolkning(p: ParsedReceipt, nyttId: () => string, imageKey?: string): Kvittoutkast {
  return {
    ...tomtKvitto(nyttId(), '', imageKey),
    store: p.store,
    purchasedAt: /^\d{4}-\d{2}-\d{2}$/.test(p.purchasedAt) ? p.purchasedAt : '',
    total: talTillText(p.total),
    source: 'llm',
    note: p.warnings.length ? p.warnings.join(' · ') : undefined,
    rader: p.items.map((i) => ({
      id: nyttId(),
      raw: i.raw,
      name: i.name,
      brand: i.brand ?? undefined,
      category: i.category,
      quantity: text(i.quantity),
      unit: i.unit,
      weight: text(i.weightGrams),
      volume: text(i.volumeMl),
      price: text(i.totalPrice),
      discount: i.discount ?? undefined,
      confidence: i.confidence,
    })),
  };
}

/** Vad som hindrar raden från att sparas, eller null. */
export function radHinder(r: Radutkast): string | null {
  const namn = r.name.trim();
  if (!namn) return 'Fyll i vad varan heter.';
  if (r.price.trim() === '') return `Fyll i priset för ${namn}.`;
  if (tolkaTal(r.price) === undefined) return `Priset "${r.price}" för ${namn} går inte att tolka.`;
  if (!((tolkaTal(r.quantity) ?? 0) > 0)) return `Antalet för ${namn} måste vara större än noll.`;
  for (const [falt, varde] of [['Vikten', r.weight], ['Volymen', r.volume]] as const) {
    if (varde.trim() !== '' && !((tolkaTal(varde) ?? 0) > 0)) {
      return `${falt} "${varde}" för ${namn} går inte att tolka. Skriv till exempel 500, eller lämna tomt.`;
    }
  }
  return null;
}

export function hinder(k: Kvittoutkast): string | null {
  if (!k.store.trim()) return 'Fyll i butik.';
  if (!k.purchasedAt) return 'Fyll i datum. Det gick inte att läsa på kvittot.';
  if (k.total.trim() === '') return 'Fyll i totalsumman.';
  if (tolkaTal(k.total) === undefined) {
    return `Totalen "${k.total}" går inte att tolka. Skriv till exempel 432,50.`;
  }
  for (const r of k.rader) {
    const h = radHinder(r);
    if (h) return h;
  }
  return null;
}

/** Radernas summa. Priser som inte går att tolka än räknas som noll. */
export function radsumma(rader: Radutkast[]): number {
  const ore = rader.reduce((a, r) => a + Math.round((tolkaTal(r.price) ?? 0) * 100), 0);
  return ore / 100;
}

/** Kräver att `hinder` är null. */
export function tillKvitto(k: Kvittoutkast): Receipt {
  return {
    id: k.id,
    store: k.store.trim(),
    purchasedAt: k.purchasedAt,
    total: tolkaTal(k.total)!,
    currency: 'SEK',
    source: k.source,
    imageKey: k.imageKey,
    note: k.note,
    createdAt: k.createdAt,
    items: k.rader.map<ReceiptItem>((r) => ({
      id: r.id,
      raw: r.raw || r.name.trim(),
      name: r.name.trim(),
      brand: r.brand,
      category: r.category,
      quantity: tolkaTal(r.quantity)!,
      unit: r.unit,
      weightGrams: tolkaTal(r.weight),
      volumeMl: tolkaTal(r.volume),
      totalPrice: tolkaTal(r.price)!,
      discount: r.discount,
      confidence: r.confidence,
    })),
  };
}
