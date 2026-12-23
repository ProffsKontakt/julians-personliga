'use client';

import type { User } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Valutor } from './kurstolk';
import * as repo from './repo';
import { supabaseBrowser } from './supabase/client';
import {
  EMPTY_STATE,
  type CashFlow,
  type Company,
  type Deal,
  type Exercise,
  type FixedCost,
  type Holding,
  type HubState,
  type Receipt,
  type Workout,
} from './types';

interface StoreValue {
  state: HubState;
  /** False tills första hämtningen är klar. Vyer visar skelett så länge. */
  ready: boolean;
  /** Senaste läs- eller skrivfel, på svenska. Null när allt gått bra. */
  error: string | null;
  /**
   * True när inget någonsin gått att hämta. Då är `state` tomt för att vi inte
   * vet, inte för att det saknas data — vyerna får inte visas som tomma.
   */
  loadFailed: boolean;
  reload: () => Promise<void>;
  clearError: () => void;
  user: User | null;
  /** Bara den här enheten, om inte `overallt` är satt. */
  signOut: (overallt?: boolean) => Promise<void>;

  /**
   * Bolaget dashboarden visar just nu. Null tills bolagen hämtats. Valet
   * ligger i localStorage — det är ett vyval, inte data, och ska överleva
   * en omladdning utan att kosta en databasrad.
   */
  activeCompany: Company | null;
  setActiveCompany: (id: string) => void;
  /*
   * Alla skrivningar svarar `true` först när databasen tagit emot raden.
   * Vid `false` ligger skälet i `error`, och den som anropar ska behålla
   * det användaren skrivit.
   */
  saveCompany: (company: Company) => Promise<boolean>;
  removeCompany: (id: string) => Promise<boolean>;

  /** Nytt eller ändrat kvitto, med alla rader. Id måste vara uuid. */
  saveReceipt: (receipt: Receipt) => Promise<boolean>;
  removeReceipt: (receipt: Receipt) => Promise<boolean>;
  saveHolding: (holding: Holding) => Promise<boolean>;
  /** Skriver bara kurs och kursdag. */
  savePrices: (kurser: { id: string; kurs: number; datum: string }[]) => Promise<boolean>;
  removeHolding: (id: string) => Promise<boolean>;
  /** Nytt eller ändrat. Id måste vara uuid. */
  saveCashflow: (c: CashFlow) => Promise<boolean>;
  removeCashflow: (id: string) => Promise<boolean>;
  /** Riksbankens senast hämtade kurser. Publika, så de ligger i localStorage. */
  valutor: Valutor;
  setValutor: (v: Valutor) => void;
  addExercise: (exercise: Omit<Exercise, 'id'>) => Promise<Exercise | null>;
  addWorkout: (workout: Omit<Workout, 'id' | 'createdAt'>) => Promise<boolean>;
  removeWorkout: (id: string) => Promise<boolean>;
  saveDeal: (deal: Deal) => Promise<boolean>;
  removeDeal: (id: string) => Promise<boolean>;
  /** Alla eller ingen. Svarar med de nya id:na, eller null när det inte gick. */
  importDeals: (deals: Omit<Deal, 'id' | 'createdAt'>[]) => Promise<string[] | null>;
  removeDeals: (ids: string[]) => Promise<boolean>;
  /** Allt utom kvittobilderna. Null när något inte gick att läsa. */
  exportera: () => Promise<repo.Sakerhetskopia | null>;
  /** Dagen en kopia senast sparades från den här enheten. */
  senasteKopia: string | null;
  setSenasteKopia: (dag: string) => void;
  /** Alla rader sparas, eller ingen. Id måste vara ett uuid. */
  saveFixedCosts: (costs: FixedCost[]) => Promise<boolean>;
  removeFixedCost: (id: string) => Promise<boolean>;
  uploadImage: (blob: Blob) => Promise<string | undefined>;
  imageUrl: (path: string) => Promise<string | null>;
}

type Utfall<T> = { ok: true; value: T } | { ok: false };

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<HubState>(EMPTY_STATE);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const harHamtat = useRef(false);
  const [user, setUser] = useState<User | null>(null);
  const [activeCompanyId, setActiveCompanyId] = useState<string | null>(null);
  const [valutor, setValutorState] = useState<Valutor>(FORSTA_VALUTOR);
  const [senasteKopia, setSenasteKopiaState] = useState<string | null>(null);
  useEffect(() => {
    setSenasteKopiaState(safeGet(SENASTE_KOPIA));
    try {
      const v = JSON.parse(safeGet(VALUTANYCKEL) ?? 'null') as Valutor | null;
      if (v && v.datum > FORSTA_VALUTOR.datum) setValutorState(v);
    } catch {
      // Trasigt innehåll: de inbyggda kurserna gäller tills nya hämtats.
    }
  }, []);

  // Klienten skapas en gång. Skapas den om vid varje render tappas
  // sessionslyssnaren och realtidskopplingarna.
  const dbRef = useRef<ReturnType<typeof supabaseBrowser> | null>(null);
  if (dbRef.current === null && typeof window !== 'undefined') {
    dbRef.current = supabaseBrowser();
  }

  const refresh = useCallback(async (userId: string) => {
    const db = dbRef.current;
    if (!db) return;
    try {
      setState(await repo.loadAll(db, userId));
      harHamtat.current = true;
      setLoadFailed(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kunde inte hämta data.');
      if (!harHamtat.current) setLoadFailed(true);
    }
  }, []);

  const reload = useCallback(async () => {
    const db = dbRef.current;
    if (!db) return;
    setError(null);
    try {
      const { data, error: authError } = await db.auth.getUser();
      if (!data.user) throw new Error(authError?.message ?? 'Du är inte inloggad.');
      setUser(data.user);
      await refresh(data.user.id);
    } catch (e) {
      setError(`Kunde inte läsa inloggningen: ${e instanceof Error ? e.message : 'okänt fel'}`);
      if (!harHamtat.current) setLoadFailed(true);
    }
  }, [refresh]);

  useEffect(() => {
    const db = dbRef.current;
    if (!db) return;

    // Före inloggningen finns ingen session att läsa; där är det inget fel.
    if (/^\/(login|auth)(\/|$)/.test(window.location.pathname)) setReady(true);
    else void reload().finally(() => setReady(true));

    const { data: sub } = db.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      if (session?.user) return;
      setState(EMPTY_STATE);
      if (event === 'SIGNED_OUT') {
        harHamtat.current = false;
        setLoadFailed(true);
        setError('Du är utloggad. Ladda om sidan för att logga in igen.');
      }
    });

    return () => {
      sub.subscription.unsubscribe();
    };
  }, [reload]);

  useEffect(() => {
    if (state.companies.length === 0) return;
    const sparat = safeGet(AKTIVT_BOLAG);
    const giltigt = activeCompanyId && state.companies.some((c) => c.id === activeCompanyId);
    if (giltigt) return;
    const kandidat = state.companies.find((c) => c.id === sparat) ?? state.companies[0];
    setActiveCompanyId(kandidat.id);
  }, [state.companies, activeCompanyId]);

  const activeCompany = useMemo(
    () => state.companies.find((c) => c.id === activeCompanyId) ?? null,
    [state.companies, activeCompanyId],
  );

  /**
   * Kör en skrivning och hämtar om allt efteråt.
   *
   * Datamängderna är små — en persons kvitton och pass — så en omhämtning
   * kostar ingenting och garanterar att det som visas är det som faktiskt
   * ligger i databasen. Optimistiska uppdateringar hade gett en snabbare
   * känsla och en hel klass av buggar på köpet.
   */
  const write = useCallback(
    async <T,>(fn: (db: repo.Db, userId: string) => Promise<T>): Promise<Utfall<T>> => {
      const db = dbRef.current;
      if (!db || !user) {
        setError('Du är inte inloggad.');
        return { ok: false };
      }
      setError(null);
      try {
        const result = await fn(db, user.id);
        await refresh(user.id);
        return { ok: true, value: result };
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Något gick fel vid sparandet.');
        return { ok: false };
      }
    },
    [user, refresh],
  );

  const value = useMemo<StoreValue>(
    () => ({
      state,
      ready,
      error,
      loadFailed,
      reload,
      user,
      clearError: () => setError(null),

      signOut: async (overallt = false) => {
        // Utan scope loggar Supabase ut varje enhet.
        await dbRef.current?.auth.signOut({ scope: overallt ? 'global' : 'local' });
        setState(EMPTY_STATE);
        setUser(null);
        window.location.href = '/login';
      },

      saveReceipt: async (receipt) => {
        const ny = !state.receipts.some((r) => r.id === receipt.id);
        return (await write((db, uid) => repo.saveReceipt(db, uid, receipt, ny))).ok;
      },

      removeReceipt: async (receipt) => {
        // Kvittot först: misslyckas det ska bilden finnas kvar.
        const utfall = await write(async (db) => {
          await repo.deleteReceipt(db, receipt.id);
          if (receipt.imageKey) await repo.deleteReceiptImage(db, receipt.imageKey);
        });
        return utfall.ok;
      },

      saveHolding: async (holding) => {
        return (await write((db, uid) => repo.upsertHolding(db, uid, holding))).ok;
      },

      savePrices: async (kurser) => {
        return (
          await write((db) =>
            Promise.all(kurser.map((k) => repo.updatePrice(db, k.id, k.kurs, k.datum))),
          )
        ).ok;
      },

      removeHolding: async (id) => {
        return (await write((db) => repo.deleteHolding(db, id))).ok;
      },

      saveCashflow: async (c) => {
        return (await write((db, uid) => repo.saveCashflow(db, uid, c))).ok;
      },

      removeCashflow: async (id) => {
        return (await write((db) => repo.deleteCashflow(db, id))).ok;
      },

      valutor,
      setValutor: (v) => {
        setValutorState(v);
        safeSet(VALUTANYCKEL, JSON.stringify(v));
      },

      addExercise: async (exercise) => {
        const utfall = await write((db, uid) => repo.insertExercise(db, uid, exercise));
        return utfall.ok ? utfall.value : null;
      },

      addWorkout: async (workout) => {
        return (await write((db, uid) => repo.insertWorkout(db, uid, workout))).ok;
      },

      removeWorkout: async (id) => {
        return (await write((db) => repo.deleteWorkout(db, id))).ok;
      },

      activeCompany,
      setActiveCompany: (id) => {
        setActiveCompanyId(id);
        safeSet(AKTIVT_BOLAG, id);
      },

      saveCompany: async (company) => {
        return (await write((db, uid) => repo.upsertCompany(db, uid, company))).ok;
      },

      removeCompany: async (id) => {
        return (await write((db) => repo.deleteCompany(db, id))).ok;
      },

      saveDeal: async (deal) => {
        // En affär utan bolag hör till det aktiva. Saknas även det finns
        // ingenting att spara mot — hellre ett tydligt fel än en rad som
        // databasen ändå avvisar.
        const companyId = deal.companyId || activeCompanyId;
        if (!companyId) {
          setError('Inget bolag valt.');
          return false;
        }
        return (await write((db, uid) => repo.upsertDeal(db, uid, { ...deal, companyId }))).ok;
      },

      removeDeal: async (id) => {
        return (await write((db) => repo.deleteDeal(db, id))).ok;
      },

      importDeals: async (deals) => {
        const utfall = await write((db, uid) => repo.insertDeals(db, uid, deals));
        return utfall.ok ? utfall.value : null;
      },

      removeDeals: async (ids) => {
        return (await write((db) => repo.deleteDeals(db, ids))).ok;
      },

      exportera: async () => {
        const db = dbRef.current;
        if (!db) return null;
        setError(null);
        try {
          return await repo.exportera(db);
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Kunde inte hämta allt.');
          return null;
        }
      },
      senasteKopia,
      setSenasteKopia: (dag) => {
        setSenasteKopiaState(dag);
        safeSet(SENASTE_KOPIA, dag);
      },

      saveFixedCosts: async (costs) => {
        const rader = costs.map((c) => ({ ...c, companyId: c.companyId || activeCompanyId || '' }));
        if (rader.some((c) => !c.companyId)) {
          setError('Inget bolag valt.');
          return false;
        }
        return (await write((db, uid) => repo.upsertFixedCosts(db, uid, rader))).ok;
      },

      removeFixedCost: async (id) => {
        return (await write((db) => repo.deleteFixedCost(db, id))).ok;
      },

      // Bilduppladdning hämtar inte om — kvittot är inte sparat ännu.
      uploadImage: async (blob) => {
        const db = dbRef.current;
        if (!db || !user) return undefined;
        try {
          return await repo.uploadReceiptImage(db, user.id, blob);
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Kunde inte ladda upp bilden.');
          return undefined;
        }
      },

      imageUrl: async (path) => {
        const db = dbRef.current;
        if (!db) return null;
        return repo.receiptImageUrl(db, path);
      },
    }),
    [state, ready, error, loadFailed, reload, user, write, activeCompany, activeCompanyId, valutor, senasteKopia],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

const AKTIVT_BOLAG = 'jarvis.aktivtBolag';
const VALUTANYCKEL = 'jarvis.valutor';
const SENASTE_KOPIA = 'jarvis.senasteKopia';

/** Riksbankens riktiga kurser den dagen. Gäller tills de första hämtats. */
const FORSTA_VALUTOR: Valutor = {
  datum: '2026-12-22',
  kurser: { SEK: 1, USD: 10.529, EUR: 11.2555, NOK: 1.06094, DKK: 1.50561 },
};

// localStorage kan kasta i privat läge och saknas vid SSR. Ett vyval är inte
// värt en krasch.
function safeGet(key: string): string | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* ignoreras */
  }
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore måste ligga inuti <StoreProvider>');
  return ctx;
}
