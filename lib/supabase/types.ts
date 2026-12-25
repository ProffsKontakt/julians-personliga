/**
 * Databastyper.
 *
 * Trimmad version av `supabase gen types typescript`. Raderna är exakta;
 * Insert och Update härleds från Row i stället för att skrivas ut tre gånger
 * per tabell. Regeneras schemat ska den här filen följa med.
 */

import type { Omgangsinnehall } from '../algoritm/beslut';
import type { Breddrad, Breddutfall } from '../algoritm/bredd';
import type { Motiv, Post } from '../algoritm/konto';
import type { Affarsfacit, Skal } from '../algoritm/larande';
import type { Forslag } from '../jarvis/forslag';
import type { Innehall, Kostnad } from '../types';

export type AccountType = 'ISK' | 'KF' | 'AF' | 'PENSION' | 'SPAR' | 'ANNAT';
export type CashflowType = 
  | 'insattning'
  | 'uttag'
  | 'utdelning'
  | 'avgift'
  | 'ranta'
  | 'skatt'
  | 'overforing';
export type CurrencyCode = 'SEK' | 'USD' | 'EUR' | 'NOK' | 'DKK';
export type HoldingKind = 'aktie' | 'fond' | 'etf' | 'krypto' | 'ranta';
export type ReceiptSource = 'llm' | 'manuell';
export type UnitCode = 'st' | 'g' | 'kg' | 'ml' | 'l' | 'forp';

export type FoodCategoryCode =
  | 'kott' | 'fisk' | 'agg' | 'mejeri' | 'frukt' | 'gronsaker' | 'notter-fron'
  | 'spannmal' | 'fett-olja' | 'dryck' | 'godis-snacks' | 'fardigmat'
  | 'krydda-sas' | 'hushall' | 'ovrigt';

export type DealUrsprungCode = 'manuell' | 'crm';

export type DealStatusCode =
  | 'lead' | 'offert' | 'forhandling' | 'vunnen' | 'fakturerad' | 'forlorad';

export type CostCategoryCode =
  | 'loner' | 'lokal' | 'fordon' | 'verktyg' | 'forsakring'
  | 'marknadsforing' | 'system' | 'redovisning' | 'ovrigt';

export type MuscleGroupCode =
  | 'brost' | 'rygg' | 'ben' | 'axlar' | 'armar' | 'core' | 'helkropp' | 'kondition';

export type ReceiptRow = {
  id: string;
  user_id: string;
  store: string;
  purchased_at: string;
  total: number;
  currency: CurrencyCode;
  source: ReceiptSource;
  image_path: string | null;
  note: string | null;
  created_at: string;
}

export type ReceiptItemRow = {
  id: string;
  receipt_id: string;
  user_id: string;
  raw: string;
  name: string;
  brand: string | null;
  category: FoodCategoryCode;
  quantity: number;
  unit: UnitCode;
  weight_grams: number | null;
  volume_ml: number | null;
  total_price: number;
  discount: number | null;
  confidence: number | null;
  /** Genererad i databasen — skrivs aldrig av klienten. */
  price_per_kg: number | null;
}

export type BankRow = {
  id: string;
  user_id: string;
  namn: string;
  created_at: string;
}

export type KontoRow = {
  id: string;
  user_id: string;
  bank_id: string;
  namn: string;
  typ: AccountType;
  saldo: number | null;
  saldo_per: string | null;
  saldo_satt: string;
  created_at: string;
}

export type HoldingRow = {
  borsapi_id: string | null;
  borsapi_namn: string | null;
  borsapi_uppdaterad: string | null;
  id: string;
  user_id: string;
  kind: HoldingKind;
  name: string;
  ticker: string | null;
  isin: string | null;
  quantity: number;
  avg_cost: number;
  last_price: number | null;
  last_price_at: string | null;
  currency: CurrencyCode;
  account: AccountType;
  konto_id: string | null;
  tags: string[];
  created_at: string;
}

export type CashflowRow = {
  id: string;
  user_id: string;
  date: string;
  amount: number;
  type: CashflowType;
  account: AccountType;
  konto_id: string | null;
  till_konto_id: string | null;
  note: string | null;
  skapad: string;
  holding_id: string | null;
  papper: string | null;
  antal: number | null;
  anskaffning: number | null;
  vinst: number | null;
}

export type KapitaldagRow = {
  id: string;
  user_id: string;
  dag: string;
  innehav: number;
  cash: number;
}

export type OmvarldsbildRow = {
  id: string;
  user_id: string;
  text: string;
  innehall: unknown;
  kallor: unknown;
  avkortad: boolean;
  skapad: string;
}

export type SlagCode = 'fond' | 'aktie';

export type MarknadRow = {
  user_id: string;
  id: string;
  slag: SlagCode;
  namn: string;
  isin: string | null;
  grupp: string;
  land: string | null;
  valuta: string;
  kurs: number;
  kursdag: string;
  rapport: string | null;
  tal: Record<string, number>;
  poang: number | null;
  delar: Record<string, number>;
  uppdaterad: string;
}

export type TipsRow = {
  id: string;
  user_id: string;
  omgang: string;
  skapad: string;
  papper: string;
  slag: SlagCode;
  namn: string;
  isin: string | null;
  grupp: string;
  valuta: string;
  poang: number | null;
  kurs: number;
  kursdag: string;
  vaxelkurs: number;
  index_kurs: number | null;
  innehall: unknown;
  status: 'ny' | 'bevakad' | 'kopt' | 'avfardad';
  status_dag: string | null;
}

export type FragaRow = {
  id: string;
  user_id: string;
  skapad: string;
  papper: string;
  typ: 'aktie' | 'etf' | 'fond';
  namn: string;
  fraga: string;
  svar: string;
  bedomning: 'kop' | 'vanta' | 'avsta' | null;
  kurs: number;
  valuta: string;
  kallor: { titel: string; url: string }[];
  /** Frågan och dess följdfrågor delar tråd. */
  trad: string;
  forslag: Forslag | null;
}

export type SamtalRow = {
  id: string;
  user_id: string;
  trad: string;
  skapad: string;
  fraga: string;
  svar: string;
  belopp: Record<string, number>;
  kallor: { titel: string; url: string }[];
  forslag: Forslag | null;
}

export type AlgoritmkontoRow = {
  id: string;
  user_id: string;
  skapad: string;
  start: number;
  takt: number;
  pausad: boolean;
  senaste: string | null;
  kors_sedan: string | null;
}

export type AlgoritmomgangRow = {
  id: string;
  user_id: string;
  skapad: string;
  version: number;
  modell: string;
  innehall: Omgangsinnehall;
  underlag: string;
  kostnad: number;
}

export type AlgoritmpostRow = {
  id: string;
  user_id: string;
  omgang: string;
  skapad: string;
  beslutad: string;
  papper: string;
  typ: Post['typ'];
  namn: string;
  valuta: Post['valuta'];
  belopp: number;
  stopp: number;
  motiv: Motiv;
  status: Post['status'];
  kop_dag: string | null;
  kop_kurs: number | null;
  kop_vaxel: number | null;
  kop_avgift: number | null;
  antal: number | null;
  salj_beslutad: string | null;
  salj_motiv: string | null;
  salj_dag: string | null;
  salj_kurs: number | null;
  salj_vaxel: number | null;
  salj_avgift: number | null;
  salj_orsak: Post['saljOrsak'];
}

export type AlgoritmbetygRow = {
  id: string;
  user_id: string;
  omgang: string;
  skapad: string;
  dag: string;
  papper: string;
  namn: string;
  valuta: Post['valuta'];
  sannolikhet: number;
  poang: number | null;
  skal: Skal;
  utfall_7: number | null;
  utfall_28: number | null;
  utfall_84: number | null;
}

export type AlgoritmbreddRow = {
  id: string;
  user_id: string;
  dag: string;
  skapad: string;
  status: 'kor' | 'klar' | 'fel';
  kors_sedan: string;
  modell: string | null;
  kostnad: number;
  rader: Breddrad[] | null;
  utfall_7: Breddutfall | null;
  utfall_28: Breddutfall | null;
  utfall_84: Breddutfall | null;
}

export type AlgoritmfacitRow = {
  id: string;
  user_id: string;
  post: string;
  omgang: string;
  skapad: string;
  utfall: Affarsfacit['utfall'];
  varfor: string;
  lardom: string;
  mot_index: number | null;
}

export type ExerciseRow = {
  id: string;
  user_id: string;
  name: string;
  muscle: MuscleGroupCode;
  bodyweight: boolean;
}

export type ProgramRow = {
  id: string;
  user_id: string;
  name: string;
  days: unknown;
  archived: boolean;
  created_at: string;
}

export type WorkoutRow = {
  id: string;
  user_id: string;
  date: string;
  name: string;
  program_id: string | null;
  day_id: string | null;
  bodyweight: number | null;
  note: string | null;
  created_at: string;
}

export type WorkoutSetRow = {
  id: string;
  workout_id: string;
  user_id: string;
  exercise_id: string;
  position: number;
  weight: number;
  reps: number;
  rir: number | null;
  warmup: boolean;
}

export type CompanyRow = {
  id: string;
  user_id: string;
  namn: string;
  kortnamn: string | null;
  orgnr: string | null;
  aktiv: boolean;
  created_at: string;
  hubb_synkad_at: string | null;
}

export type DealRow = {
  id: string;
  user_id: string;
  company_id: string;
  kund: string;
  titel: string;
  status: DealStatusCode;
  varde: number;
  rorlig_kostnad: number;
  sannolikhet: number | null;
  oppnad: string;
  stangd: string | null;
  kalla: string | null;
  saljare: string | null;
  innehall: Innehall | null;
  kostnad: Kostnad | null;
  kostnad_okand: boolean;
  note: string | null;
  created_at: string;
  /** Genererad i databasen (varde - rorlig_kostnad) — skrivs aldrig av klienten. */
  tb: number | null;
  ursprung: DealUrsprungCode;
  extern_id: string | null;
  synkad_at: string | null;
}

export type FixedCostRow = {
  id: string;
  user_id: string;
  company_id: string;
  manad: string;
  aterkommer: boolean;
  slutar: string | null;
  kategori: CostCategoryCode;
  belopp: number;
  note: string | null;
  created_at: string;
  ursprung: DealUrsprungCode;
  extern_id: string | null;
}

export type MalRow = {
  id: string;
  user_id: string;
  company_id: string;
  namn: string;
  start: string;
  slut: string;
  ordervarde: number;
  marginal: number | null;
  created_at: string;
}

export type TankeRow = {
  id: string;
  user_id: string;
  rubrik: string;
  anteckning: string | null;
  lage: 'ide' | 'pagar' | 'klar';
  created_at: string;
}

/*
 * Insert och Update hålls avsiktligt lösa (Record<string, unknown>).
 * Raderna vi bygger för insert konstrueras för hand i lib/repo.ts och
 * typas av Row-typerna ovan; att dessutom härleda exakta Insert-typer
 * gjorde generiken olöslig för supabase-js och allt föll till never.
 */
type Rel = {
  foreignKeyName: string;
  columns: string[];
  isOneToOne: boolean;
  referencedRelation: string;
  referencedColumns: string[];
};

/*
 * Relationerna måste deklareras, annars vägrar den typade klienten lösa
 * inbäddade uttryck som `select('*, receipt_items(*)')` och svarar med
 * SelectQueryError i stället för rader.
 */
type Table<Row extends Record<string, unknown>, R extends readonly Rel[] = []> = {
  Row: Row;
  Insert: Record<string, unknown>;
  Update: Record<string, unknown>;
  Relationships: R;
};

const fk = <
  N extends string,
  C extends string,
  T extends string,
>(
  foreignKeyName: N,
  column: C,
  referencedRelation: T,
) => ({
  foreignKeyName,
  columns: [column] as [C],
  isOneToOne: false as const,
  referencedRelation,
  referencedColumns: ['id'] as ['id'],
});

type ReceiptItemRels = [ReturnType<typeof fk<'receipt_items_receipt_id_fkey', 'receipt_id', 'receipts'>>];
type WorkoutSetRels = [
  ReturnType<typeof fk<'workout_sets_exercise_id_fkey', 'exercise_id', 'exercises'>>,
  ReturnType<typeof fk<'workout_sets_workout_id_fkey', 'workout_id', 'workouts'>>,
];
type WorkoutRels = [ReturnType<typeof fk<'workouts_program_id_fkey', 'program_id', 'programs'>>];

export type Database = {
  __InternalSupabase: { PostgrestVersion: '14.5' };
  public: {
    Tables: {
      receipts: Table<ReceiptRow>;
      receipt_items: Table<ReceiptItemRow, ReceiptItemRels>;
      banker: Table<BankRow>;
      konton: Table<KontoRow>;
      holdings: Table<HoldingRow>;
      cashflows: Table<CashflowRow>;
      kapital_historik: Table<KapitaldagRow>;
      omvarldsbilder: Table<OmvarldsbildRow>;
      marknad: Table<MarknadRow>;
      tips: Table<TipsRow>;
      fragor: Table<FragaRow>;
      samtal: Table<SamtalRow>;
      algoritmkonton: Table<AlgoritmkontoRow>;
      algoritmomgangar: Table<AlgoritmomgangRow>;
      algoritmposter: Table<AlgoritmpostRow>;
      algoritmbetyg: Table<AlgoritmbetygRow>;
      algoritmfacit: Table<AlgoritmfacitRow>;
      algoritmbredd: Table<AlgoritmbreddRow>;
      exercises: Table<ExerciseRow>;
      programs: Table<ProgramRow>;
      workouts: Table<WorkoutRow, WorkoutRels>;
      workout_sets: Table<WorkoutSetRow, WorkoutSetRels>;
      companies: Table<CompanyRow>;
      deals: Table<DealRow>;
      fixed_costs: Table<FixedCostRow>;
      mal: Table<MalRow>;
      tankar: Table<TankeRow>;
    };
    Views: { [_ in never]: never };
    Functions: {
      far_hubben: { Args: Record<never, never>; Returns: boolean };
      synka_hubben: {
        Args: { p_bolag: string; p_affarer: Record<string, unknown>[]; p_kostnader: Record<string, unknown>[] };
        Returns: undefined;
      };
      skriv_marknad: { Args: { p_slag: SlagCode; p_rader: Record<string, unknown>[] }; Returns: number };
      bokfor_handel: { Args: { p_flode: Record<string, unknown>; p_nytt: Record<string, unknown> | null }; Returns: undefined };
      angra_handel: { Args: { p_id: string }; Returns: undefined };
      marknadslage: {
        Args: Record<never, never>;
        Returns: { slag: SlagCode; grupp: string; antal: number; bedomda: number; uppdaterad: string }[];
      };
      samtalslista: {
        Args: { p_sok: string; p_fore: string | null; p_antal: number };
        Returns: {
          sort: 'jarvis' | 'papper'; id: string; typ: string | null; rubrik: string; antal: number; senast: string;
          fraga: string; svar: string; belopp: Record<string, number>;
        }[];
      };
      samtalsminne: {
        Args: { p_fraga: string; p_trad: string };
        Returns: { skapad: string; namn: string | null; fraga: string; svar: string }[];
      };
      skriv_algoritmomgang: {
        Args: { p_omgang: Record<string, unknown>; p_kop: Record<string, unknown>[]; p_salj: Record<string, unknown>[]; p_dag: string; p_betyg: Record<string, unknown>[]; p_facit: Record<string, unknown>[] };
        Returns: string;
      };
      ta_algoritmbredd: { Args: { p_dag: string; p_auto: boolean }; Returns: string | null };
      mat_algoritmbetyg: { Args: { p_rader: Record<string, unknown>[] }; Returns: number };
      facitveckor: { Args: Record<never, never>; Returns: string[] };
      poangens_facit: {
        Args: { p_vecka: string };
        Returns: { slag: SlagCode; femtedel: number; antal: number; utveckling: number }[];
      };
    };
    Enums: {
      account_type: AccountType;
      cashflow_type: CashflowType;
      cost_category: CostCategoryCode;
      deal_status: DealStatusCode;
      deal_ursprung: DealUrsprungCode;
      currency: CurrencyCode;
      food_category: FoodCategoryCode;
      holding_kind: HoldingKind;
      muscle_group: MuscleGroupCode;
      papper_slag: SlagCode;
      tips_status: TipsRow['status'];
      receipt_source: ReceiptSource;
      unit: UnitCode;
    };
    CompositeTypes: { [_ in never]: never };
  };
}
