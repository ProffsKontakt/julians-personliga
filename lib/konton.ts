import type { HoldingValuation, Vaxelkurser } from './analytics';
import type { AccountType, Bank, CashFlow, Holding, Konto } from './types';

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
 * Räknas raden, eller är den redan med i ett inskrivet belopp? Utan inskrivet
 * belopp räknas allt. Från samma dag räknas bara det som lagts in efteråt.
 */
export function efterSaldot(c: Pick<CashFlow, 'date' | 'skapad'>, k: Konto): boolean {
  if (k.saldoPer === undefined) return true;
  return c.date > k.saldoPer || (c.date === k.saldoPer && Date.parse(c.skapad) > Date.parse(k.saldoSatt ?? ''));
}

const summa = (rader: CashFlow[], tal: (c: CashFlow) => number) => rader.reduce((a, c) => a + tal(c), 0);
/** Det bokförda köpen kostat minus det som sålts av, i papperets valuta. */
const bokfort = (rader: CashFlow[]) =>
  summa(rader, (c) => (c.type === 'kop' ? 1 : -1) * (c.anskaffning ?? 0));

/**
 * Vad kontots innehav kostat utöver de köp som är bokförda, i kronor. Ett innehav
 * som bara är inlagt med antal och GAV har också betalats med pengar på kontot.
 */
function obokfort(kontoId: string, floden: CashFlow[], innehav: Holding[], fx: Vaxelkurser) {
  let kronor = 0;
  let ungefar = false;
  for (const h of innehav) {
    if (h.kontoId !== kontoId) continue;
    const kostat = h.quantity * h.avgCost;
    const rest = kostat - bokfort(floden.filter((c) => c.holdingId === h.id));
    // GAV är avrundat i databasen, och det ska inte se ut som ett köp.
    if (Math.abs(rest) <= 0.01 + kostat * 0.0001) continue;
    kronor += rest * fx[h.currency];
    ungefar ||= h.currency !== 'SEK';
  }
  // Det som sålts helt finns inte kvar som innehav. Köptes det aldrig bokfört
  // säger försäljningen vad det kostade, annars hade pengarna räknats två gånger.
  const borta = floden.filter((c) => c.papper !== undefined && c.holdingId === undefined);
  for (const papper of new Set(borta.map((c) => c.papper))) {
    const rader = borta.filter((c) => c.papper === papper);
    const salda = rader.filter((c) => c.type === 'salj');
    const salt = summa(salda, (c) => c.anskaffning ?? 0);
    const fattas = -bokfort(rader);
    if (salda.at(-1)?.kontoId !== kontoId || fattas <= 0.01 + salt * 0.0001) continue;
    kronor += (fattas / salt) * summa(salda, (c) => c.amount - (c.vinst ?? 0));
  }
  return { kronor, ungefar };
}

/** Kontot med ett nytt cashbelopp. Utan inskrivet belopp betyder minus att insättningar saknas. */
export function medBelopp(k: Konto, belopp: number, ungefar = k.ungefar): Konto {
  const cash = Math.round(belopp * 100) / 100;
  const ut = { ...k, cash, saknas: undefined, ungefar: ungefar || undefined };
  if (k.saldo !== undefined || cash >= 0) return ut;
  // Ett par kronor är avrundningen på ett GAV, inte en glömd insättning.
  return cash > -10 ? { ...ut, cash: 0 } : { ...ut, cash: undefined, saknas: -cash };
}

/**
 * Kontona med dagens cash: insatt och sålt minus uttaget och det som köpen kostat.
 * Har någon rättat beloppet mot banken utgår räkningen från det, och bara det som
 * hänt efteråt läggs till.
 */
export function medCash(konton: Konto[], floden: CashFlow[], innehav: Holding[], fx: Vaxelkurser): Konto[] {
  return konton.map((k) => {
    const hant = summa(floden, (c) => (efterSaldot(c, k) ? paverkar(c, k.id) : 0));
    if (k.saldo !== undefined) return medBelopp(k, k.saldo + hant, false);
    const kop = obokfort(k.id, floden, innehav, fx);
    return medBelopp(k, hant - kop.kronor, kop.ungefar);
  });
}

/** All cash. Ett konto där insättningar saknas är okänt, inte tomt. */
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
