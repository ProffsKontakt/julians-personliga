import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './supabase/types';
import type { Omvarldsinnehall } from './omvarldsschema';
import { SEED_EXERCISES } from './seed';
import {
  EMPTY_STATE,
  SCHEMA_VERSION,
  type Bank,
  type CashFlow,
  type Kalla,
  type Company,
  type Deal,
  type Exercise,
  type FixedCost,
  type Handel,
  type Holding,
  type HubState,
  type Kapitaldag,
  type Konto,
  type Mal,
  type Tanke,
  type Receipt,
  type Workout,
} from './types';

export type Db = SupabaseClient<Database>;

/*
 * Kartläggning mellan databasens snake_case och domänmodellens camelCase.
 *
 * Konverteringen ligger samlad här av en anledning: numeric-kolumner kommer
 * tillbaka som strängar från PostgREST när de är stora nog, och det är den
 * sortens fel som annars sipprar ut i gränssnittet som "NaN kr".
 */
const n = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));
const maybe = (v: unknown): number | undefined =>
  v === null || v === undefined ? undefined : Number(v);

/* ------------------------------------------------------------------ */
/* Läsning                                                             */
/* ------------------------------------------------------------------ */

const SIDA = 1000;

/**
 * Databasen svarar med högst 1 000 rader och säger inte till när det finns
 * fler. Läs sida för sida, annars försvinner resten tyst. Sorteringen måste
 * vara entydig (id sist), annars kan en rad hamna mellan två sidor.
 */
export async function alla<T>(
  sida: (fran: number, till: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const data: T[] = [];
  for (;;) {
    const svar = await sida(data.length, data.length + SIDA - 1);
    if (svar.error) return { data, error: svar.error };
    data.push(...(svar.data ?? []));
    if ((svar.data?.length ?? 0) < SIDA) return { data, error: null };
  }
}

const TABELLER = [
  'companies',
  'deals',
  'fixed_costs',
  'mal',
  'tankar',
  'banker',
  'konton',
  'holdings',
  'cashflows',
  'kapital_historik',
  'tips',
  'fragor',
  'samtal',
  'algoritmkonton',
  'algoritmomgangar',
  'algoritmposter',
  'algoritmbetyg',
  'algoritmfacit',
  'algoritmbredd',
  'omvarldsbilder',
  'receipts',
  'receipt_items',
  'exercises',
  'programs',
  'workouts',
  'workout_sets',
] as const;

export interface Sakerhetskopia {
  skapad: string;
  version: number;
  tabeller: Record<string, unknown[]>;
}

/** Raderna precis som de ligger i databasen, med id, så att de går att lägga tillbaka. */
export async function exportera(db: Db): Promise<Sakerhetskopia> {
  const tabeller: Record<string, unknown[]> = {};
  await Promise.all(
    TABELLER.map(async (t) => {
      const { data, error } = await alla<unknown>((a, b) =>
        db.from(t).select('*').order('id').range(a, b),
      );
      check(error, `Kunde inte läsa ${t}`);
      tabeller[t] = data;
    }),
  );
  return { skapad: new Date().toISOString(), version: SCHEMA_VERSION, tabeller };
}

type Lasare = { [D in Del]: (db: Db, userId: string) => Promise<HubState[D]> };
export type Del = Exclude<keyof HubState, keyof typeof EJ_LAST>;

/** Det som inte läses från databasen. */
const EJ_LAST = { version: SCHEMA_VERSION, programs: EMPTY_STATE.programs };

/*
 * En läsare per del av tillståndet, så att en sparning kan hämta om just det
 * den ändrade. Ett läsfel kastas alltid: det får aldrig se ut som en tom
 * databas, för då hade appen visat "inga affärer" och lagt in startdatan igen.
 */
const LASARE: Lasare = {
  receipts: loadReceipts,
  workouts: loadWorkouts,

  banker: async (db) => {
    const { data, error } = await db.from('banker').select('*').order('namn');
    check(error, 'Kunde inte läsa bankerna');
    return (data ?? []).map((b) => ({ id: b.id, namn: b.namn }));
  },

  konton: async (db) => {
    const { data, error } = await db.from('konton').select('*').order('namn');
    check(error, 'Kunde inte läsa kontona');
    return (data ?? []).map((k) => ({
      id: k.id,
      bankId: k.bank_id,
      namn: k.namn,
      typ: k.typ,
      // maybe(), inte n(): en okänd cash är inte noll kronor.
      saldo: maybe(k.saldo),
      saldoPer: k.saldo_per ?? undefined,
      saldoSatt: k.saldo_satt,
    }));
  },

  holdings: async (db) => {
    const { data, error } = await db
      .from('holdings')
      .select('*')
      .order('created_at', { ascending: false });
    check(error, 'Kunde inte läsa innehaven');
    return (data ?? []).map((h) => ({
      id: h.id,
      kind: h.kind,
      name: h.name,
      ticker: h.ticker ?? undefined,
      isin: h.isin ?? undefined,
      quantity: n(h.quantity),
      avgCost: n(h.avg_cost),
      lastPrice: maybe(h.last_price),
      lastPriceAt: h.last_price_at ?? undefined,
      currency: h.currency,
      account: h.account,
      kontoId: h.konto_id ?? undefined,
      tags: h.tags ?? [],
      createdAt: h.created_at,
      borsapiId: h.borsapi_id ?? undefined,
      borsapiNamn: h.borsapi_namn ?? undefined,
    }));
  },

  cashflows: async (db) => {
    const { data, error } = await alla((a, b) =>
      db.from('cashflows').select('*').order('date', { ascending: false }).order('id').range(a, b),
    );
    check(error, 'Kunde inte läsa kassaflödena');
    return data.map((c) => ({
      id: c.id,
      date: c.date,
      amount: n(c.amount),
      type: c.type,
      account: c.account,
      kontoId: c.konto_id ?? undefined,
      tillKontoId: c.till_konto_id ?? undefined,
      note: c.note ?? undefined,
      skapad: c.skapad,
      holdingId: c.holding_id ?? undefined,
      papper: c.papper ?? undefined,
      antal: maybe(c.antal),
      anskaffning: maybe(c.anskaffning),
      vinst: maybe(c.vinst),
    }));
  },

  kapitalhistorik: async (db) => {
    const { data, error } = await alla((a, b) => db.from('kapital_historik').select('*').order('dag').range(a, b));
    check(error, 'Kunde inte läsa portföljens historik');
    return data.map((d) => ({ dag: d.dag, innehav: n(d.innehav), cash: n(d.cash) }));
  },

  omvarldsbild: async (db) => {
    const { data, error } = await db
      .from('omvarldsbilder')
      .select('text, innehall, kallor, avkortad, skapad')
      .order('skapad', { ascending: false })
      .limit(1);
    check(error, 'Kunde inte läsa omvärldsbilden');
    const bild = data?.[0];
    return bild
      ? { ...bild, innehall: (bild.innehall ?? null) as Omvarldsinnehall | null, kallor: bild.kallor as Kalla[] }
      : null;
  },

  exercises: async (db, userId) => {
    const { data, error } = await db.from('exercises').select('*').order('name');
    check(error, 'Kunde inte läsa övningarna');
    let rader = data ?? [];
    // Första inloggningen: lägg in grundbiblioteket så man kan logga ett pass
    // direkt i stället för att först mata in en övningskatalog.
    if (rader.length === 0) {
      const lagda = await db
        .from('exercises')
        .insert(
          SEED_EXERCISES.map((e) => ({
            user_id: userId,
            name: e.name,
            muscle: e.muscle,
            bodyweight: e.bodyweight ?? false,
          })),
        )
        .select();
      rader = lagda.data ?? [];
    }
    return rader.map((e) => ({
      id: e.id,
      name: e.name,
      muscle: e.muscle,
      bodyweight: e.bodyweight,
    }));
  },

  companies: async (db, userId) => {
    const { data, error } = await db.from('companies').select('*').order('created_at');
    check(error, 'Kunde inte läsa bolagen');
    let rader = data ?? [];
    // Första inloggningen: det första bolaget är känt — Optimera Energi — så det
    // läggs in direkt i stället för att mötas av ett tomt formulär. Unik-
    // villkoret på (user_id, namn) gör att två flikar inte kan skapa två.
    if (rader.length === 0) {
      const lagda = await db
        .from('companies')
        .insert({ user_id: userId, namn: FORSTA_BOLAGET, kortnamn: 'OE' })
        .select();
      rader = lagda.data ?? [];
    }
    return rader.map((c) => ({
      id: c.id,
      namn: c.namn,
      kortnamn: c.kortnamn ?? undefined,
      orgnr: c.orgnr ?? undefined,
      aktiv: c.aktiv,
      createdAt: c.created_at,
      hubbSynkadAt: c.hubb_synkad_at ?? undefined,
    }));
  },

  deals: async (db) => {
    const { data, error } = await alla((a, b) =>
      db.from('deals').select('*').order('oppnad', { ascending: false }).order('id').range(a, b),
    );
    check(error, 'Kunde inte läsa affärerna');
    return data.map((d) => ({
      id: d.id,
      companyId: d.company_id,
      kund: d.kund,
      titel: d.titel,
      status: d.status,
      varde: n(d.varde),
      rorligKostnad: n(d.rorlig_kostnad),
      // maybe(), inte n(): 0 % sannolikhet och "aldrig satt" är olika saker.
      sannolikhet: maybe(d.sannolikhet),
      oppnad: d.oppnad,
      stangd: d.stangd ?? undefined,
      kalla: d.kalla ?? undefined,
      saljare: d.saljare ?? undefined,
      innehall: d.innehall ?? undefined,
      kostnad: d.kostnad ?? undefined,
      kostnadOkand: d.kostnad_okand,
      note: d.note ?? undefined,
      createdAt: d.created_at,
      ursprung: d.ursprung,
      externId: d.extern_id ?? undefined,
      synkadAt: d.synkad_at ?? undefined,
    }));
  },

  fixedCosts: async (db) => {
    const { data, error } = await db
      .from('fixed_costs')
      .select('*')
      .order('manad', { ascending: false });
    check(error, 'Kunde inte läsa de fasta kostnaderna');
    return (data ?? []).map((c) => ({
      id: c.id,
      companyId: c.company_id,
      manad: c.manad,
      aterkommer: c.aterkommer,
      slutar: c.slutar ?? undefined,
      kategori: c.kategori,
      belopp: n(c.belopp),
      note: c.note ?? undefined,
      createdAt: c.created_at,
      ursprung: c.ursprung,
    }));
  },

  mal: async (db) => {
    const { data, error } = await db.from('mal').select('*').order('start');
    check(error, 'Kunde inte läsa målen');
    return (data ?? []).map((m) => ({
      id: m.id,
      companyId: m.company_id,
      namn: m.namn,
      start: m.start,
      slut: m.slut,
      ordervarde: n(m.ordervarde),
      marginal: maybe(m.marginal),
    }));
  },

  tankar: async (db) => {
    const { data, error } = await alla((a, b) =>
      db.from('tankar').select('*').order('created_at', { ascending: false }).order('id').range(a, b),
    );
    check(error, 'Kunde inte läsa tankarna');
    return data.map((t) => ({
      id: t.id,
      rubrik: t.rubrik,
      anteckning: t.anteckning ?? undefined,
      lage: t.lage,
      createdAt: t.created_at,
    }));
  },
};

/** Läser de namngivna delarna samtidigt. */
export async function hamta<D extends Del>(
  db: Db,
  userId: string,
  delar: readonly D[],
): Promise<Pick<HubState, D>> {
  const par = await Promise.all(delar.map(async (d) => [d, await LASARE[d](db, userId)] as const));
  return Object.fromEntries(par) as Pick<HubState, D>;
}

export async function loadAll(db: Db, userId: string): Promise<HubState> {
  return { ...EMPTY_STATE, ...(await hamta(db, userId, Object.keys(LASARE) as Del[])) };
}

async function loadReceipts(db: Db): Promise<Receipt[]> {
  const { data, error } = await alla((a, b) =>
    db
      .from('receipts')
      .select('*, receipt_items(*)')
      .order('purchased_at', { ascending: false })
      .order('id')
      .range(a, b),
  );
  check(error, 'Kunde inte läsa kvittona');

  return (data ?? []).map((r) => ({
    id: r.id,
    store: r.store,
    purchasedAt: r.purchased_at,
    total: n(r.total),
    // Kolumnen delar enum med innehaven, men ett svenskt matkvitto är alltid
    // i kronor. Domänmodellen håller den snäv med flit.
    currency: 'SEK',
    source: r.source,
    imageKey: r.image_path ?? undefined,
    createdAt: r.created_at,
    note: r.note ?? undefined,
    items: (r.receipt_items ?? []).map((i) => ({
      id: i.id,
      raw: i.raw,
      name: i.name,
      brand: i.brand ?? undefined,
      category: i.category,
      quantity: n(i.quantity),
      unit: i.unit,
      weightGrams: maybe(i.weight_grams),
      volumeMl: maybe(i.volume_ml),
      totalPrice: n(i.total_price),
      discount: maybe(i.discount),
      confidence: maybe(i.confidence),
    })),
  }));
}

async function loadWorkouts(db: Db): Promise<Workout[]> {
  const { data, error } = await alla((a, b) =>
    db
      .from('workouts')
      .select('*, workout_sets(*)')
      .order('date', { ascending: false })
      .order('id')
      .range(a, b),
  );
  check(error, 'Kunde inte läsa passen');

  return (data ?? []).map((w) => {
    // Seten ligger platt i databasen. Gruppera per övning och behåll ordningen.
    const byExercise = new Map<string, Workout['exercises'][number]>();
    const sets = [...(w.workout_sets ?? [])].sort((a, b) => a.position - b.position);

    for (const s of sets) {
      const entry = byExercise.get(s.exercise_id) ?? { exerciseId: s.exercise_id, sets: [] };
      entry.sets.push({
        id: s.id,
        weight: n(s.weight),
        reps: s.reps,
        rir: s.rir ?? undefined,
        warmup: s.warmup,
      });
      byExercise.set(s.exercise_id, entry);
    }

    return {
      id: w.id,
      date: w.date,
      name: w.name,
      programId: w.program_id ?? undefined,
      dayId: w.day_id ?? undefined,
      bodyweight: maybe(w.bodyweight),
      note: w.note ?? undefined,
      createdAt: w.created_at,
      exercises: [...byExercise.values()],
    };
  });
}

/* ------------------------------------------------------------------ */
/* Skrivning                                                           */
/* ------------------------------------------------------------------ */

/** Kastar med databasens egen text — den säger mer än ett generiskt fel. */
function check(error: { message: string } | null, vad: string): void {
  if (error) throw new Error(`${vad}: ${error.message}`);
}

/**
 * Sparar ett kvitto med alla rader, nytt eller ändrat.
 *
 * Det är flera anrop och alltså inte atomärt. Id:n sätts av klienten, så ett
 * nytt försök efter ett avbrott skriver över samma rader i stället för att
 * dubblera dem. Borttagna rader raderas sist: går något fel dessförinnan har
 * ingenting försvunnit.
 */
export async function saveReceipt(
  db: Db,
  userId: string,
  receipt: Receipt,
  ny: boolean,
): Promise<void> {
  const { error } = await db.from('receipts').upsert({
    id: receipt.id,
    user_id: userId,
    store: receipt.store,
    purchased_at: receipt.purchasedAt,
    total: receipt.total,
    currency: receipt.currency,
    source: receipt.source,
    image_path: receipt.imageKey ?? null,
    note: receipt.note ?? null,
  });
  check(error, 'Kunde inte spara kvittot');

  if (receipt.items.length > 0) {
    const { error: itemError } = await db.from('receipt_items').upsert(
      receipt.items.map((i) => ({
        id: i.id,
        receipt_id: receipt.id,
        user_id: userId,
        raw: i.raw,
        name: i.name,
        brand: i.brand ?? null,
        category: i.category,
        quantity: i.quantity,
        unit: i.unit,
        weight_grams: i.weightGrams ?? null,
        volume_ml: i.volumeMl ?? null,
        total_price: i.totalPrice,
        discount: i.discount ?? null,
        confidence: i.confidence ?? null,
      })),
    );

    // Raderna är poängen med kvittot. Ett nytt kvitto utan sina rader är värre
    // än inget; ett befintligt får däremot aldrig raderas för att en ändring föll.
    if (itemError) {
      if (ny) await db.from('receipts').delete().eq('id', receipt.id);
      throw new Error(`Kunde inte spara varuraderna: ${itemError.message}`);
    }
  }

  if (ny) return;
  const kvar = db.from('receipt_items').delete().eq('receipt_id', receipt.id);
  const { error: raderaError } = await (receipt.items.length > 0
    ? kvar.not('id', 'in', `(${receipt.items.map((i) => i.id).join(',')})`)
    : kvar);
  check(raderaError, 'Kunde inte ta bort de strukna varorna');
}

export async function deleteReceipt(db: Db, id: string): Promise<void> {
  // receipt_items försvinner via on delete cascade.
  const { error } = await db.from('receipts').delete().eq('id', id);
  check(error, 'Kunde inte ta bort kvittot');
}

const holdingRow = (h: Holding) => ({
  kind: h.kind,
  name: h.name,
  ticker: h.ticker ?? null,
  isin: h.isin ?? null,
  quantity: h.quantity,
  avg_cost: h.avgCost,
  last_price: h.lastPrice ?? null,
  last_price_at: h.lastPriceAt ?? null,
  currency: h.currency,
  account: h.account,
  konto_id: h.kontoId ?? null,
  tags: h.tags,
  borsapi_id: h.borsapiId ?? null,
  borsapi_namn: h.borsapiNamn ?? null,
  borsapi_uppdaterad: h.borsapiId ? new Date().toISOString() : null,
});

export async function upsertHolding(db: Db, userId: string, h: Holding): Promise<void> {
  const row = { user_id: userId, ...holdingRow(h) };

  // Ett id som inte är en uuid betyder att raden är ny och skapad i klienten.
  const existing = isUuid(h.id);
  const { error } = existing
    ? await db.from('holdings').update(row).eq('id', h.id)
    : await db.from('holdings').insert(row);

  check(error, 'Kunde inte spara innehavet');
}

/** Id sätts av klienten, så ett nytt försök dubblerar inte. */
export async function saveBank(db: Db, userId: string, b: Bank): Promise<void> {
  const { error } = await db.from('banker').upsert({ id: b.id, user_id: userId, namn: b.namn });
  check(error, 'Kunde inte spara banken');
}

/** Tar med sig bankens konton. Innehav och kassaflöden ligger kvar utan konto. */
export async function deleteBank(db: Db, id: string): Promise<void> {
  const { error } = await db.from('banker').delete().eq('id', id);
  check(error, 'Kunde inte ta bort banken');
}

export async function saveKonto(db: Db, userId: string, k: Konto): Promise<void> {
  const { error } = await db
    .from('konton')
    .upsert({
      id: k.id,
      user_id: userId,
      bank_id: k.bankId,
      namn: k.namn,
      typ: k.typ,
      saldo: k.saldo ?? null,
      saldo_per: k.saldoPer ?? null,
      ...(k.saldoSatt && { saldo_satt: k.saldoSatt }),
    });
  check(error, 'Kunde inte spara kontot');
}

export async function deleteKonto(db: Db, id: string): Promise<void> {
  const { error } = await db.from('konton').delete().eq('id', id);
  check(error, 'Kunde inte ta bort kontot');
}

/** Bara kontot, så att en samtidig kurshämtning inte skrivs över. */
export async function setHoldingKonto(db: Db, id: string, kontoId: string): Promise<void> {
  const { error } = await db.from('holdings').update({ konto_id: kontoId }).eq('id', id);
  check(error, 'Kunde inte spara kontot');
}

/** Bara kursen, så att en samtidig ändring av innehavet inte skrivs över. */
export async function updatePrice(db: Db, id: string, kurs: number, datum: string): Promise<void> {
  const { error } = await db
    .from('holdings')
    .update({ last_price: kurs, last_price_at: `${datum}T12:00:00Z` })
    .eq('id', id);
  check(error, 'Kunde inte spara kursen');
}

export async function deleteHolding(db: Db, id: string): Promise<void> {
  const { error } = await db.from('holdings').delete().eq('id', id);
  check(error, 'Kunde inte ta bort innehavet');
}

/** Nytt eller ändrat. Id sätts av klienten, så ett nytt försök dubblerar inte. */
export async function saveCashflow(db: Db, userId: string, c: CashFlow): Promise<void> {
  const { error } = await db.from('cashflows').upsert({
    id: c.id,
    user_id: userId,
    date: c.date,
    amount: c.amount,
    type: c.type,
    account: c.account,
    konto_id: c.kontoId ?? null,
    till_konto_id: c.tillKontoId ?? null,
    note: c.note ?? null,
    skapad: c.skapad,
  });
  check(error, 'Kunde inte spara kassaflödet');
}

/** Bokför raden och räknar om innehavet i ett svep. `nytt` är ett innehav som inte fanns. */
export async function bokforHandel(db: Db, h: Handel, nytt?: Holding): Promise<void> {
  const { error } = await db.rpc('bokfor_handel', {
    p_flode: {
      id: h.id,
      date: h.date,
      type: h.type,
      amount: h.amount,
      antal: h.antal,
      account: h.account,
      konto_id: h.kontoId ?? null,
      holding_id: h.holdingId ?? null,
      vaxelkurs: h.vaxelkurs,
      skapad: h.skapad,
    },
    p_nytt: nytt ? { ...holdingRow(nytt), id: nytt.id } : null,
  });
  check(error, h.type === 'kop' ? 'Kunde inte bokföra köpet' : 'Kunde inte bokföra försäljningen');
}

/** Tar bort köpet eller försäljningen och lägger tillbaka innehavet som det var. */
export async function angraHandel(db: Db, id: string): Promise<void> {
  const { error } = await db.rpc('angra_handel', { p_id: id });
  check(error, 'Kunde inte ta bort raden');
}

export async function sparaKapitaldag(db: Db, userId: string, d: Kapitaldag): Promise<void> {
  const { error } = await db.from('kapital_historik').upsert({ user_id: userId, ...d }, { onConflict: 'user_id,dag' });
  check(error, 'Kunde inte spara dagens värde');
}

export async function deleteCashflow(db: Db, id: string): Promise<void> {
  const { error } = await db.from('cashflows').delete().eq('id', id);
  check(error, 'Kunde inte ta bort kassaflödet');
}

export async function insertExercise(
  db: Db,
  userId: string,
  e: Omit<Exercise, 'id'>,
): Promise<Exercise> {
  const { data, error } = await db
    .from('exercises')
    .insert({
      user_id: userId,
      name: e.name,
      muscle: e.muscle,
      bodyweight: e.bodyweight ?? false,
    })
    .select()
    .single();

  check(error, 'Kunde inte spara övningen');
  if (!data) throw new Error('Övningen sparades men gav ingen rad tillbaka');

  return { id: data.id, name: data.name, muscle: data.muscle, bodyweight: data.bodyweight };
}

export async function insertWorkout(
  db: Db,
  userId: string,
  workout: Omit<Workout, 'id' | 'createdAt'>,
): Promise<void> {
  const { data, error } = await db
    .from('workouts')
    .insert({
      user_id: userId,
      date: workout.date,
      name: workout.name,
      program_id: workout.programId ?? null,
      day_id: workout.dayId ?? null,
      bodyweight: workout.bodyweight ?? null,
      note: workout.note ?? null,
    })
    .select('id')
    .single();

  check(error, 'Kunde inte spara passet');
  if (!data) throw new Error('Passet sparades men gav ingen id tillbaka');

  const sets = workout.exercises.flatMap((ex) =>
    ex.sets.map((s, i) => ({
      workout_id: data.id,
      user_id: userId,
      exercise_id: ex.exerciseId,
      position: i + 1,
      weight: s.weight,
      reps: s.reps,
      rir: s.rir ?? null,
      warmup: s.warmup ?? false,
    })),
  );

  if (sets.length === 0) return;

  const { error: setError } = await db.from('workout_sets').insert(sets);
  if (setError) {
    await db.from('workouts').delete().eq('id', data.id);
    throw new Error(`Kunde inte spara seten: ${setError.message}`);
  }
}

export async function deleteWorkout(db: Db, id: string): Promise<void> {
  const { error } = await db.from('workouts').delete().eq('id', id);
  check(error, 'Kunde inte ta bort passet');
}

/* ------------------------------------------------------------------ */
/* Kvittobilder                                                        */
/* ------------------------------------------------------------------ */

const BUCKET = 'kvitton';

/** Sökvägen måste börja med user_id — storage-policyn läser första mappnivån. */
export async function uploadReceiptImage(
  db: Db,
  userId: string,
  blob: Blob,
): Promise<string> {
  const path = `${userId}/${crypto.randomUUID()}.jpg`;
  const { error } = await db.storage
    .from(BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg', upsert: false });

  check(error, 'Kunde inte ladda upp kvittobilden');
  return path;
}

/** Tidsbegränsad länk. Bucketen är privat — ingen publik URL finns. */
export async function receiptImageUrl(db: Db, path: string): Promise<string | null> {
  const { data } = await db.storage.from(BUCKET).createSignedUrl(path, 60 * 10);
  return data?.signedUrl ?? null;
}

export async function deleteReceiptImage(db: Db, path: string): Promise<void> {
  await db.storage.from(BUCKET).remove([path]);
}

/* ------------------------------------------------------------------ */
/* Företag                                                             */
/* ------------------------------------------------------------------ */

/** Namnet på bolaget som läggs in vid första inloggningen. */
export const FORSTA_BOLAGET = 'Optimera Energi';

export async function upsertCompany(db: Db, userId: string, c: Company): Promise<void> {
  const row = {
    user_id: userId,
    namn: c.namn,
    kortnamn: c.kortnamn ?? null,
    orgnr: c.orgnr ?? null,
    aktiv: c.aktiv,
  };

  const { error } = isUuid(c.id)
    ? await db.from('companies').update(row).eq('id', c.id)
    : await db.from('companies').insert(row);

  check(error, 'Kunde inte spara bolaget');
}

/** Tar bort bolaget och, via on delete cascade, alla dess affärer och kostnader. */
export async function deleteCompany(db: Db, id: string): Promise<void> {
  const { error } = await db.from('companies').delete().eq('id', id);
  check(error, 'Kunde inte ta bort bolaget');
}

/**
 * Tar bort hubbens rader och kopplingen. Kopplingen sist: bryts det på vägen
 * går det att trycka igen.
 */
export async function kopplaFranHubben(db: Db, id: string): Promise<void> {
  for (const tabell of ['deals', 'fixed_costs'] as const) {
    const { error } = await db.from(tabell).delete().eq('company_id', id).eq('ursprung', 'crm');
    check(error, 'Kunde inte ta bort hubbens rader');
  }
  const { error } = await db.from('companies').update({ hubb_synkad_at: null }).eq('id', id);
  check(error, 'Kunde inte koppla från hubben');
}

function dealRad(userId: string, d: Omit<Deal, 'id' | 'createdAt'>) {
  return {
    user_id: userId,
    company_id: d.companyId,
    kund: d.kund,
    titel: d.titel,
    status: d.status,
    varde: d.varde,
    rorlig_kostnad: d.rorligKostnad,
    sannolikhet: d.sannolikhet ?? null,
    oppnad: d.oppnad,
    // Databasen har ett villkor som kopplar stangd till status. Vi skickar
    // null för öppna affärer i stället för att låta ett gammalt datum ligga
    // kvar när en affär öppnas igen.
    stangd: d.stangd ?? null,
    kalla: d.kalla ?? null,
    note: d.note ?? null,
    // Databasen kräver att extern_id följer ursprung. En manuell affär får
    // aldrig ett externt id, och en CRM-affär måste ha ett.
    ursprung: d.ursprung,
    extern_id: d.ursprung === 'crm' ? (d.externId ?? null) : null,
    synkad_at: d.synkadAt ?? null,
  };
}

export async function upsertDeal(db: Db, userId: string, d: Deal): Promise<void> {
  const row = dealRad(userId, d);
  const { error } = isUuid(d.id)
    ? await db.from('deals').update(row).eq('id', d.id)
    : await db.from('deals').insert(row);

  check(error, 'Kunde inte spara affären');
}

/** Alla i ETT anrop, alltså alla eller ingen. Svarar med de nya id:na. */
export async function insertDeals(
  db: Db,
  userId: string,
  deals: Omit<Deal, 'id' | 'createdAt'>[],
): Promise<string[]> {
  const rader = deals.map((d) => ({ id: crypto.randomUUID(), ...dealRad(userId, d) }));
  const { error } = await db.from('deals').insert(rader);
  check(error, 'Kunde inte lägga in affärerna');
  return rader.map((r) => r.id);
}

export async function deleteDeals(db: Db, ids: string[]): Promise<void> {
  // Id:na står i adressen, som har en längsta längd.
  for (let i = 0; i < ids.length; i += 100) {
    const { error } = await db.from('deals').delete().in('id', ids.slice(i, i + 100));
    check(error, 'Kunde inte ta bort alla affärer');
  }
}

export async function deleteDeal(db: Db, id: string): Promise<void> {
  const { error } = await db.from('deals').delete().eq('id', id);
  check(error, 'Kunde inte ta bort affären');
}

/**
 * Sparar en eller flera kostnader i ETT anrop, alltså allt eller inget.
 *
 * Ett nytt belopp från en viss månad är två rader: den gamla avslutas och en
 * ny tar vid. Går bara den ena igenom räknas kostnaden dubbelt eller inte alls.
 */
export async function upsertFixedCosts(db: Db, userId: string, costs: FixedCost[]): Promise<void> {
  const { error } = await db.from('fixed_costs').upsert(
    costs.map((c) => ({
      id: c.id,
      user_id: userId,
      company_id: c.companyId,
      manad: c.manad,
      aterkommer: c.aterkommer,
      slutar: c.aterkommer ? (c.slutar ?? null) : null,
      kategori: c.kategori,
      belopp: c.belopp,
      note: c.note ?? null,
    })),
  );

  check(error, 'Kunde inte spara kostnaden');
}

export async function deleteFixedCost(db: Db, id: string): Promise<void> {
  const { error } = await db.from('fixed_costs').delete().eq('id', id);
  check(error, 'Kunde inte ta bort kostnaden');
}

export async function saveMal(db: Db, userId: string, m: Mal): Promise<void> {
  const { error } = await db.from('mal').upsert({
    id: m.id,
    user_id: userId,
    company_id: m.companyId,
    namn: m.namn,
    start: m.start,
    slut: m.slut,
    ordervarde: m.ordervarde,
    marginal: m.marginal ?? null,
  });
  check(error, 'Kunde inte spara målet');
}

export async function deleteMal(db: Db, id: string): Promise<void> {
  const { error } = await db.from('mal').delete().eq('id', id);
  check(error, 'Kunde inte ta bort målet');
}

export async function saveTanke(db: Db, userId: string, t: Tanke): Promise<void> {
  const { error } = await db.from('tankar').upsert({
    id: t.id,
    user_id: userId,
    rubrik: t.rubrik,
    anteckning: t.anteckning ?? null,
    lage: t.lage,
    created_at: t.createdAt,
  });
  check(error, 'Kunde inte spara tanken');
}

export async function deleteTanke(db: Db, id: string): Promise<void> {
  const { error } = await db.from('tankar').delete().eq('id', id);
  check(error, 'Kunde inte ta bort tanken');
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
