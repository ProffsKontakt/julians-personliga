import type { Slag } from './marknad/papper';
import type { Tipsinnehall } from './marknad/tipsschema';
import type { Omvarldsinnehall } from './omvarldsschema';

/**
 * Domänmodeller för hubben.
 *
 * Allt pris anges i minsta enhet? Nej — vi kör `number` i SEK (kronor, decimaler).
 * Öresfel är ointressanta här; vi mäter trender, inte bokföring.
 */

export type ISODate = string; // 'YYYY-MM-DD'
export type ISODateTime = string; // full ISO 8601

/* ------------------------------------------------------------------ */
/* Kvitton / mat                                                       */
/* ------------------------------------------------------------------ */

export const FOOD_CATEGORIES = [
  'kott',
  'fisk',
  'agg',
  'mejeri',
  'frukt',
  'gronsaker',
  'notter-fron',
  'spannmal',
  'fett-olja',
  'dryck',
  'godis-snacks',
  'fardigmat',
  'krydda-sas',
  'hushall',
  'ovrigt',
] as const;

export type FoodCategory = (typeof FOOD_CATEGORIES)[number];

export const UNITS = ['st', 'g', 'kg', 'ml', 'l', 'forp'] as const;
export type Unit = (typeof UNITS)[number];

export interface ReceiptItem {
  id: string;
  /** Råa raden från kvittot, oförändrad. Behövs för att kunna rätta LLM:en. */
  raw: string;
  /** Normaliserat namn, t.ex. "Nötfärs 12%". */
  name: string;
  brand?: string;
  category: FoodCategory;
  quantity: number;
  unit: Unit;
  /** Total mängd i gram när varan väger något. 2 × 500 g → 1000. */
  weightGrams?: number;
  /** Total volym i ml när varan är flytande. */
  volumeMl?: number;
  /** Pris för hela raden, efter rabatt. */
  totalPrice: number;
  /** Rabatt som dragits på raden (positivt tal). */
  discount?: number;
  /** Osäkerhet från modellen, 0–1. Under 0.6 → flagga för manuell koll. */
  confidence?: number;
}

export interface Receipt {
  id: string;
  store: string;
  purchasedAt: ISODate;
  /** Totalsumma enligt kvittot. Jämförs mot summan av raderna. */
  total: number;
  currency: 'SEK';
  items: ReceiptItem[];
  /** Nyckel in i bildlagret (IndexedDB). */
  imageKey?: string;
  source: 'llm' | 'manuell';
  createdAt: ISODateTime;
  note?: string;
}

/* ------------------------------------------------------------------ */
/* Kapital                                                             */
/* ------------------------------------------------------------------ */

export const HOLDING_KINDS = ['aktie', 'fond', 'etf', 'krypto', 'ranta'] as const;
export type HoldingKind = (typeof HOLDING_KINDS)[number];

export const ACCOUNT_TYPES = ['ISK', 'KF', 'AF', 'PENSION', 'SPAR', 'ANNAT'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export interface Bank {
  id: string;
  namn: string;
}

/** Ett konto hos en bank, t.ex. ett ISK. */
export interface Konto {
  id: string;
  bankId: string;
  namn: string;
  typ: AccountType;
  /** En rättning mot banken, inskriven för hand. Saknas den räknas allt ur raderna och innehaven. */
  saldo?: number;
  /** Dagen beloppet gällde. Finns alltid när `saldo` finns. */
  saldoPer?: ISODate;
  /** När beloppet skrevs in. Skiljer rader från samma dag åt. */
  saldoSatt?: ISODateTime;
  /** Cashen i dag, framräknad av `medCash()`. Saknas när det köpts för mer än som satts in. */
  cash?: number;
  /** Så mycket mer än insättningarna har köpen kostat. Bara när `cash` saknas. */
  saknas?: number;
  /** Ett köp i utländsk valuta utan bokfört kronbelopp är räknat på dagens kurs. */
  ungefar?: boolean;
}

export type Currency = 'SEK' | 'USD' | 'EUR' | 'NOK' | 'DKK';

export interface Holding {
  id: string;
  kind: HoldingKind;
  name: string;
  ticker?: string;
  isin?: string;
  /** Antal aktier / fondandelar. Decimaler tillåtna (fonder). */
  quantity: number;
  /** Genomsnittligt anskaffningsvärde per andel, i `currency`. */
  avgCost: number;
  currency: Currency;
  /** Senast kända kurs per andel, i `currency`. */
  lastPrice?: number;
  lastPriceAt?: ISODateTime;
  /** Kontotypen från innan kontona fanns. Gäller bara när `kontoId` saknas. */
  account: AccountType;
  kontoId?: string;
  /** Fri taggning: "halvledare", "utdelning", "USA". Driver exponeringsvyn. */
  tags: string[];
  createdAt: ISODateTime;
  /**
   * Bolagets id hos borsapi.se. Sätts när innehavet kopplats till ett riktigt
   * bolag, och är det som gör rapportkalender, insynshandel och blankning
   * möjliga att hämta. Null för fonder och utländska aktier.
   */
  borsapiId?: string;
  borsapiNamn?: string;
}

export const CASHFLOW_TYPES = [
  'insattning',
  'uttag',
  'overforing',
  'utdelning',
  'ranta',
  'avgift',
  'skatt',
] as const;
/** Köp och försäljningar bokförs mot ett innehav, aldrig i insättningsformuläret. */
export type CashFlowType = (typeof CASHFLOW_TYPES)[number] | 'kop' | 'salj';

export interface CashFlow {
  id: string;
  date: ISODate;
  /** Alltid positivt; `type` bestämmer riktningen. */
  amount: number;
  type: CashFlowType;
  /** Som på innehaven: gäller bara när `kontoId` saknas. */
  account: AccountType;
  kontoId?: string;
  /** Mottagaren, bara för en överföring mellan egna konton. */
  tillKontoId?: string;
  note?: string;
  /** När raden lades in, inte dagen den gäller. */
  skapad: ISODateTime;
  /** Bara på köp och försäljningar. */
  holdingId?: string;
  papper?: string;
  antal?: number;
  /** Vad andelarna kostade, i papperets egen valuta. */
  anskaffning?: number;
  /** Kronor, bara på en försäljning. */
  vinst?: number;
}

/** Ett köp eller en försäljning på väg till databasen, som räknar om innehavet. */
export interface Handel {
  id: string;
  date: ISODate;
  type: 'kop' | 'salj';
  /** Kronor som lämnar eller når kontot, med courtage. */
  amount: number;
  antal: number;
  account: AccountType;
  kontoId?: string;
  holdingId?: string;
  /** Kronor per enhet av innehavets valuta. */
  vaxelkurs: number;
  skapad: ISODateTime;
}

/** Portföljens värde en dag. */
export interface Kapitaldag {
  dag: ISODate;
  innehav: number;
  cash: number;
}

export interface Kalla {
  titel: string;
  url: string;
}

/** En lägesbild. Alla sparas; appen visar den senaste. */
export interface Omvarldsbild {
  /** Läget i några meningar. För bilder från före december 2026 är det hela bilden. */
  text: string;
  innehall: Omvarldsinnehall | null;
  kallor: Kalla[];
  /** Någon del hann inte bli klar. */
  avkortad: boolean;
  skapad: ISODateTime;
}

export type Tipsstatus = 'ny' | 'bevakad' | 'kopt' | 'avfardad';

/** Ett köptips, med priset den dagen så att det går att följa upp. */
export interface Tips {
  id: string;
  /** Tips som gavs samtidigt. */
  omgang: string;
  skapad: ISODateTime;
  /** Pappret i `marknad`. */
  papper: string;
  slag: Slag;
  namn: string;
  isin?: string;
  grupp: string;
  valuta: string;
  poang?: number;
  kurs: number;
  kursdag: ISODate;
  /** Kronor för en enhet av valutan den dagen. */
  vaxelkurs: number;
  /** En global indexfond samma dag. */
  indexKurs?: number;
  innehall: Tipsinnehall;
  status: Tipsstatus;
  statusDag?: ISODate;
}

/* ------------------------------------------------------------------ */
/* Kraft (träning)                                                     */
/* ------------------------------------------------------------------ */

export interface Exercise {
  id: string;
  name: string;
  /** Primär muskelgrupp — används för volymfördelningen. */
  muscle:
    | 'brost'
    | 'rygg'
    | 'ben'
    | 'axlar'
    | 'armar'
    | 'core'
    | 'helkropp'
    | 'kondition';
  /** Egen kroppsvikt räknas inte som extern belastning i volymberäkningen. */
  bodyweight?: boolean;
}

export interface ProgramExercise {
  exerciseId: string;
  sets: number;
  /** Målintervall, t.ex. "6-8". Fritext med flit — verkligheten är rörig. */
  repRange: string;
  /** Vilotid i sekunder. */
  rest?: number;
  note?: string;
}

export interface Program {
  id: string;
  name: string;
  /** Ett pass i programmet, t.ex. "Push A". */
  days: { id: string; name: string; exercises: ProgramExercise[] }[];
  createdAt: ISODateTime;
  archived?: boolean;
}

export interface SetEntry {
  id: string;
  weight: number; // kg, extern belastning
  reps: number;
  /** Reps in reserve. Valfritt men guld värt för progressionsanalys. */
  rir?: number;
  warmup?: boolean;
}

export interface WorkoutExercise {
  exerciseId: string;
  sets: SetEntry[];
}

export interface Workout {
  id: string;
  date: ISODate;
  programId?: string;
  dayId?: string;
  name: string;
  exercises: WorkoutExercise[];
  /** Kroppsvikt vid passet, om noterad. */
  bodyweight?: number;
  note?: string;
  createdAt: ISODateTime;
}

/* ------------------------------------------------------------------ */
/* Företag                                                             */
/* ------------------------------------------------------------------ */

/**
 * Ett bolag. Optimera Energi är det första; fler ska till.
 *
 * Varje affär och fast kostnad hör till ett bolag, och dashboarden visar ett
 * bolag i taget. Det är därför "aktivt bolag" är ett tillstånd i appen och
 * inte en kolumn i databasen.
 */
export interface Company {
  id: string;
  namn: string;
  /** Kortnamn i växlaren, t.ex. "OE". Saknas det härleds ett ur namnet. */
  kortnamn?: string;
  orgnr?: string;
  aktiv: boolean;
  createdAt: ISODateTime;
  /** När hubben senast hämtades. Saknas: bolaget är inte kopplat. */
  hubbSynkadAt?: ISODateTime;
}

/**
 * Varifrån raden kommer. `crm` betyder att ett externt system äger den:
 * appen visar den men skriver den inte, annars skrivs ändringen över vid
 * nästa synk.
 */
export const DEAL_URSPRUNG = ['manuell', 'crm'] as const;
export type DealUrsprung = (typeof DEAL_URSPRUNG)[number];

/**
 * Affärens läge i säljprocessen.
 *
 * `vunnen` och `fakturerad` är båda vunna — skillnaden är om pengarna kommit
 * in. Täckningsbidraget räknas från `vunnen`; likviditeten först vid
 * `fakturerad`. Utan den uppdelningen går det inte att se skillnad på en bra
 * månad och en månad där allt ligger i kundfordringar.
 */
export const DEAL_STATUSES = [
  'lead',
  'offert',
  'forhandling',
  'vunnen',
  'fakturerad',
  'forlorad',
] as const;

export type DealStatus = (typeof DEAL_STATUSES)[number];

/** Statusar som räknas som intäkt. Allt annat är pipeline eller förlust. */
export const WON_STATUSES: readonly DealStatus[] = ['vunnen', 'fakturerad'];

export const DEAL_OPEN_STATUSES: readonly DealStatus[] = ['lead', 'offert', 'forhandling'];

export const PRODUKTER = ['sol', 'batteri', 'laddbox', 'varmepump', 'ovrigt'] as const;
export type Produkt = (typeof PRODUKTER)[number];

/** Vad en affär från hubben innehåller. Lagras som det kom, i en jsonb-kolumn. */
export interface Innehall {
  produkter: Produkt[];
  batteri: { marke: string; modell: string | null; kwh: number | null } | null;
  paneler: number | null;
  rader: { kategori: string; namn: string; antal: number }[];
}

/** Vad den rörliga kostnaden består av. Fakturorna gäller när de finns, annars kalkylen. */
export interface Kostnad {
  material: number;
  arbete: number;
  material_faktura: boolean;
  arbete_faktura: boolean;
}

export interface Deal {
  id: string;
  companyId: string;
  kund: string;
  titel: string;
  status: DealStatus;
  /** Intäkt exklusive moms, SEK. */
  varde: number;
  /**
   * Rörlig kostnad för affären: material, underentreprenör, installationstid.
   * Allt som försvinner om affären inte blir av. Fasta kostnader hör inte hit
   * — de ligger i `FixedCost` och dras av först på resultatraden.
   */
  rorligKostnad: number;
  /**
   * Sannolikhet 0–100. Driver den viktade pipelinen. Null betyder att den
   * aldrig satts — då utesluts affären ur viktningen i stället för att
   * tilldelas en påhittad siffra.
   */
  sannolikhet?: number;
  /** När affären öppnades. */
  oppnad: ISODate;
  /** När den vanns eller förlorades. Null så länge den är öppen. */
  stangd?: ISODate;
  /** Varifrån affären kom: "rekommendation", "Hemsida", "kalla samtal" … */
  kalla?: string;
  /** Säljarens namn. Bara från hubben. */
  saljare?: string;
  /** Saknas för handskrivna affärer och för det hubben inte vet. */
  innehall?: Innehall;
  /** Bara från hubben. */
  kostnad?: Kostnad;
  /** Hubben vet inte vad affären kostade. Fråga `kostnadOkand()`, inte det här fältet. */
  kostnadOkand?: boolean;
  note?: string;
  createdAt: ISODateTime;
  ursprung: DealUrsprung;
  /** CRM:ets eget id. Finns bara när `ursprung` är `crm`. */
  externId?: string;
  /** När en synk senast skrev raden. */
  synkadAt?: ISODateTime;
}

export const COST_CATEGORIES = [
  'loner',
  'lokal',
  'fordon',
  'verktyg',
  'forsakring',
  'marknadsforing',
  'system',
  'redovisning',
  'ovrigt',
] as const;

export type CostCategory = (typeof COST_CATEGORIES)[number];

/**
 * Fast kostnad, för en månad eller återkommande. Ligger separat från affärerna eftersom den
 * löper oavsett om något säljs — det är precis den skillnaden som gör
 * täckningsbidraget meningsfullt.
 */
export interface FixedCost {
  id: string;
  companyId: string;
  /** Månaden kostnaden hör till, som 'YYYY-MM'. För en återkommande: den första. */
  manad: string;
  /** Löper varje månad från och med `manad`. */
  aterkommer: boolean;
  /** Sista månaden för en återkommande kostnad. Undefined = löper tills vidare. */
  slutar?: string;
  kategori: CostCategory;
  belopp: number;
  note?: string;
  createdAt: ISODateTime;
  /** `crm`: hubben äger raden och den går inte att ändra här. Saknas på nya rader. */
  ursprung?: DealUrsprung;
}

/** Vad ett bolag ska nå under en period, oftast ett räkenskapsår. */
export interface Mal {
  id: string;
  companyId: string;
  namn: string;
  /** Första och sista månaden, som 'YYYY-MM'. */
  start: string;
  slut: string;
  ordervarde: number;
  /** Resultat i procent av ordervärdet. */
  marginal?: number;
}

/** Hur långt en tanke har kommit, i den ordning den vandrar över boarden. */
export const TANKELAGEN = ['ide', 'pagar', 'klar'] as const;
export type Tankelage = (typeof TANKELAGEN)[number];

/** En idé på tankeboarden. */
export interface Tanke {
  id: string;
  rubrik: string;
  anteckning?: string;
  lage: Tankelage;
  createdAt: ISODateTime;
}

/* ------------------------------------------------------------------ */
/* Hela databasen                                                      */
/* ------------------------------------------------------------------ */

export interface HubState {
  receipts: Receipt[];
  banker: Bank[];
  konton: Konto[];
  holdings: Holding[];
  cashflows: CashFlow[];
  kapitalhistorik: Kapitaldag[];
  omvarldsbild: Omvarldsbild | null;
  exercises: Exercise[];
  programs: Program[];
  workouts: Workout[];
  companies: Company[];
  deals: Deal[];
  fixedCosts: FixedCost[];
  mal: Mal[];
  tankar: Tanke[];
  /** Schemaversion — gör migrering möjlig när modellen ändras. */
  version: number;
}

export const SCHEMA_VERSION = 4;

export const EMPTY_STATE: HubState = {
  receipts: [],
  banker: [],
  konton: [],
  holdings: [],
  cashflows: [],
  kapitalhistorik: [],
  omvarldsbild: null,
  exercises: [],
  programs: [],
  workouts: [],
  companies: [],
  deals: [],
  fixedCosts: [],
  mal: [],
  tankar: [],
  version: SCHEMA_VERSION,
};
