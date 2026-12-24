import type { HoldingValuation } from './analytics';
import type { AccountType, Bank, CashFlow, Konto } from './types';

export const KONTOTYP: Record<AccountType, string> = {
  ISK: 'ISK',
  KF: 'Kapitalförsäkring',
  AF: 'Aktie- och fondkonto',
  PENSION: 'Pension',
  SPAR: 'Spar- eller bankkonto',
  ANNAT: 'Annat konto',
};

type Med = { kontoId?: string; account: AccountType };

export function bankFor(r: Med, banker: Bank[], konton: Konto[]): Bank | undefined {
  const konto = konton.find((k) => k.id === r.kontoId);
  return banker.find((b) => b.id === konto?.bankId);
}

/** "Banken · Mitt ISK". `undefined` när kontot inte finns. */
export function kontonamn(id: string | undefined, banker: Bank[], konton: Konto[]): string | undefined {
  const konto = konton.find((k) => k.id === id);
  if (!konto) return undefined;
  const bank = banker.find((b) => b.id === konto.bankId);
  return bank ? `${bank.namn} · ${konto.namn}` : konto.namn;
}

/** Kontot en rad hör till, eller att inget är valt. En gammal kontotyp visas som det den är. */
export function kontotext(r: Med, banker: Bank[], konton: Konto[]): string {
  return (
    kontonamn(r.kontoId, banker, konton) ??
    (r.account === 'ANNAT' ? 'inget konto valt' : `${r.account}, inget konto valt`)
  );
}

export interface Kontolage {
  innehav: number;
  varde: number;
  /** Insatt minus uttaget, med överföringar från och till andra konton. */
  netto: number;
  /** Finns det någon rad bakom `netto`? Utan rader är det okänt, inte noll. */
  harFloden: boolean;
}

export interface Cash {
  summa: number;
  /** Konton med känt belopp, även noll kronor. */
  kanda: number;
  okanda: number;
}

/** Vad en rad gör med cashen på ett konto. */
function paverkar(c: CashFlow, kontoId: string): number {
  if (c.type === 'overforing') {
    return (c.tillKontoId === kontoId ? c.amount : 0) - (c.kontoId === kontoId ? c.amount : 0);
  }
  if (c.kontoId !== kontoId) return 0;
  return c.type === 'uttag' || c.type === 'avgift' || c.type === 'skatt' || c.type === 'kop' ? -c.amount : c.amount;
}

/**
 * Hände raden efter att beloppet skrevs in? Det som hänt före är redan med i det.
 * Från samma dag räknas bara det som lagts in efteråt.
 */
export function efterSaldot(c: Pick<CashFlow, 'date' | 'skapad'>, k: Konto): boolean {
  if (k.saldoPer === undefined) return false;
  return c.date > k.saldoPer || (c.date === k.saldoPer && Date.parse(c.skapad) > Date.parse(k.saldoSatt ?? ''));
}

/** Kontona med dagens cash: det inskrivna plus allt som hänt efteråt. Okänd förblir okänd. */
export function medCash(konton: Konto[], floden: CashFlow[]): Konto[] {
  return konton.map((k) =>
    k.saldo === undefined
      ? k
      : {
          ...k,
          cash:
            Math.round(floden.reduce((a, c) => a + (efterSaldot(c, k) ? paverkar(c, k.id) : 0), k.saldo) * 100) / 100,
        },
  );
}

/** All cash. Ett konto utan inskrivet belopp är okänt, inte tomt. */
export function cashPaKonton(konton: Konto[]): Cash {
  const kanda = konton.filter((k) => k.cash !== undefined);
  return {
    summa: kanda.reduce((a, k) => a + k.cash!, 0),
    kanda: kanda.length,
    okanda: konton.length - kanda.length,
  };
}

/** Innehavens värde och egna pengar per konto. */
export function perKonto(
  konton: Konto[],
  varden: HoldingValuation[],
  floden: CashFlow[],
): Map<string, Kontolage> {
  const ut = new Map<string, Kontolage>(
    konton.map((k) => [k.id, { innehav: 0, varde: 0, netto: 0, harFloden: false }]),
  );
  for (const v of varden) {
    const l = ut.get(v.holding.kontoId ?? '');
    if (!l) continue;
    l.innehav += 1;
    l.varde += v.marketValue;
  }
  const flytta = (id: string | undefined, belopp: number) => {
    const l = ut.get(id ?? '');
    if (!l) return;
    l.netto += belopp;
    l.harFloden = true;
  };
  for (const c of floden) {
    if (c.type === 'insattning') flytta(c.kontoId, c.amount);
    if (c.type === 'uttag' || c.type === 'overforing') flytta(c.kontoId, -c.amount);
    if (c.type === 'overforing') flytta(c.tillKontoId, c.amount);
  }
  return ut;
}
