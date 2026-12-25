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
import { AKTIVT_BOLAG } from './forstaBolag';
import { glomFondsvar } from './fondsvar';
import type { Samtalsrad } from './jarvis/bibliotek';
import { lasBiblioteket, lasSamtal, raderaSamtal, senasteSamtalet, type Replik } from './jarvis/lager';
import type { Papper } from './marknad/papper';
import * as lager from './marknad/lager';
import { summarize } from './analytics';
import { cashPaKonton, medCash } from './konton';
import * as repo from './repo';
import { today } from './utils';
import { supabaseBrowser } from './supabase/client';
import {
  EMPTY_STATE,
  type Bank,
  type CashFlow,
  type Company,
  type Deal,
  type Exercise,
  type FixedCost,
  type Handel,
  type Holding,
  type HubState,
  type Konto,
  type Mal,
  type Tanke,
  type Receipt,
  type Tipsstatus,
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

  /** Hämtningen från hubben. Felet hör hemma vid kopplingen, inte i skalets banner. */
  hubben: { pagar: boolean; fel: string | null };
  synkaHubben: (bolag: string) => Promise<void>;
  kopplaFranHubben: (bolag: string) => Promise<boolean>;

  /** Nytt eller ändrat kvitto, med alla rader. Id måste vara uuid. */
  saveReceipt: (receipt: Receipt) => Promise<boolean>;
  removeReceipt: (receipt: Receipt) => Promise<boolean>;
  /** Id måste vara uuid. */
  saveBank: (bank: Bank) => Promise<boolean>;
  /** Bankens konton försvinner också. Innehav och insättningar blir kvar utan konto. */
  removeBank: (id: string) => Promise<boolean>;
  saveKonto: (konto: Konto) => Promise<boolean>;
  removeKonto: (id: string) => Promise<boolean>;
  setHoldingKonto: (id: string, kontoId: string) => Promise<boolean>;
  saveHolding: (holding: Holding) => Promise<boolean>;
  /** Skriver bara kurs och kursdag. */
  savePrices: (kurser: { id: string; kurs: number; datum: string }[]) => Promise<boolean>;
  removeHolding: (id: string) => Promise<boolean>;
  /** Nytt eller ändrat. Id måste vara uuid. */
  saveCashflow: (c: CashFlow) => Promise<boolean>;
  removeCashflow: (id: string) => Promise<boolean>;
  /** Köp eller försäljning: raden, cashen och innehavet ändras i samma svep. */
  bokforHandel: (h: Handel, nytt?: Holding) => Promise<boolean>;
  angraHandel: (id: string) => Promise<boolean>;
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
  /** Id måste vara ett uuid. */
  saveMal: (mal: Mal) => Promise<boolean>;
  removeMal: (id: string) => Promise<boolean>;
  /** Id måste vara ett uuid. */
  saveTanke: (tanke: Tanke) => Promise<boolean>;
  removeTanke: (id: string) => Promise<boolean>;
  /** Fonderna, aktierna och köptipsen. Läses av sidan som visar dem, inte vid start. */
  marknad: Marknad;
  /** Samtalen med Jarvis. Läses när rutan eller biblioteket öppnas. */
  jarvis: Jarvissamtal;
  uploadImage: (blob: Blob) => Promise<string | undefined>;
  imageUrl: (path: string) => Promise<string | null>;
}

export interface Marknad {
  pagar: boolean;
  fel: string | null;
  /** Ökar när listorna lästs in på nytt, så att den som visar dem läser om. */
  version: number;
  /** Läser in allt från källan om det som finns är gammalt. */
  uppdatera: () => Promise<void>;
  /** Läsningarna kastar vid fel, med ett meddelande som går att visa. */
  lage: () => Promise<lager.Marknadslage[]>;
  sok: (s: lager.Sokning, fran: number) => Promise<Papper[]>;
  tips: () => ReturnType<typeof lager.lasTips>;
  sattStatus: (id: string, status: Tipsstatus) => Promise<void>;
  veckor: () => Promise<string[]>;
  facit: (vecka: string) => Promise<lager.Facitrad[]>;
  fragor: (papper: string) => Promise<lager.Fraga[]>;
  senasteFragor: () => Promise<lager.Fragehuvud[]>;
  raderaFraga: (id: string) => Promise<void>;
}

export interface Jarvissamtal {
  las: (trad: string) => Promise<Replik[]>;
  senaste: () => Promise<{ trad: string; skapad: string } | null>;
  radera: (trad: string) => Promise<void>;
  /** Alla samtal, även frågorna om papper. */
  lista: (sok: string, fore: string | null) => Promise<Samtalsrad[]>;
}

type Utfall<T> = { ok: true; value: T } | { ok: false };

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({
  children,
  forsta = null,
  forstaBolag = null,
}: {
  children: ReactNode;
  /** Det servern redan läst. `null`: den kunde inte, läs själv. */
  forsta?: HubState | null;
  /** Bolaget som visades senast, ur kakan. */
  forstaBolag?: string | null;
}) {
  const [last, setState] = useState<HubState>(forsta ?? EMPTY_STATE);
  const [valutor, setValutorState] = useState<Valutor>(FORSTA_VALUTOR);
  // Dagens cash räknas ut här, en gång, så att varje vy visar samma belopp.
  const state = useMemo(
    () => ({ ...last, konton: medCash(last.konton, last.cashflows, last.holdings, valutor.kurser) }),
    [last, valutor],
  );
  const [ready, setReady] = useState(forsta !== null);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const harHamtat = useRef(forsta !== null);
  const [user, setUser] = useState<User | null>(null);
  const [activeCompanyId, setActiveCompanyId] = useState<string | null>(
    () => (forsta?.companies.find((c) => c.id === forstaBolag) ?? forsta?.companies[0])?.id ?? null,
  );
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

  /** Utan `delar` läses allt. */
  const refresh = useCallback(async (userId: string, delar?: readonly repo.Del[]) => {
    const db = dbRef.current;
    if (!db) return;
    try {
      const nytt = delar ? await repo.hamta(db, userId, delar) : await repo.loadAll(db, userId);
      setState((innan) => ({ ...innan, ...nytt }));
      harHamtat.current = true;
      setLoadFailed(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kunde inte hämta data.');
      if (!harHamtat.current) setLoadFailed(true);
    }
  }, []);

  const las = useCallback(
    async (redanLast: boolean) => {
      const db = dbRef.current;
      if (!db) return;
      setError(null);
      try {
        // getSession(), inte getUser(): id:t används bara för att fråga, och
        // databasen prövar token vid varje rad. Ett extra anrop hade fördröjt
        // starten utan att skydda något. På servern gäller fortfarande getUser().
        const { data, error: authError } = await db.auth.getSession();
        const anvandare = data.session?.user;
        if (!anvandare) throw new Error(authError?.message ?? 'Du är inte inloggad.');
        setUser(anvandare);
        if (!redanLast) await refresh(anvandare.id);
      } catch (e) {
        setError(`Kunde inte läsa inloggningen: ${e instanceof Error ? e.message : 'okänt fel'}`);
        if (!harHamtat.current) setLoadFailed(true);
      }
    },
    [refresh],
  );
  const reload = useCallback(() => las(false), [las]);

  useEffect(() => {
    const db = dbRef.current;
    if (!db) return;

    // Före inloggningen finns ingen session att läsa; där är det inget fel.
    if (/^\/(login|auth)(\/|$)/.test(window.location.pathname)) setReady(true);
    else void las(harHamtat.current).finally(() => setReady(true));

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
  }, [las]);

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
   * Kör en skrivning och hämtar om de delar den kan ha ändrat.
   *
   * Omhämtningen garanterar att det som visas är det som faktiskt ligger i
   * databasen. Raderar databasen följdrader (ett bolag tar med sig sina
   * affärer) ska även de delarna nämnas. Optimistiska uppdateringar hade gett en snabbare
   * känsla och en hel klass av buggar på köpet.
   */
  const write = useCallback(
    async <T,>(
      delar: readonly repo.Del[],
      fn: (db: repo.Db, userId: string) => Promise<T>,
    ): Promise<Utfall<T>> => {
      const db = dbRef.current;
      if (!db || !user) {
        setError('Du är inte inloggad.');
        return { ok: false };
      }
      setError(null);
      try {
        const result = await fn(db, user.id);
        await refresh(user.id, delar);
        return { ok: true, value: result };
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Något gick fel vid sparandet.');
        return { ok: false };
      }
    },
    [user, refresh],
  );

  const [hubben, setHubben] = useState<StoreValue['hubben']>({ pagar: false, fel: null });
  const hubbForsok = useRef(0);
  const hubbPagar = useRef(false);
  const synkaHubben = useCallback(
    async (bolag: string) => {
      if (!user || hubbPagar.current) return;
      hubbPagar.current = true;
      hubbForsok.current = Date.now();
      setHubben({ pagar: true, fel: null });
      let fel: string | null = null;
      try {
        const res = await fetch('/api/crm/synk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bolag }),
        });
        if (res.ok) await refresh(user.id, ['companies', 'deals', 'fixedCosts']);
        else fel = ((await res.json()) as { message: string }).message;
      } catch {
        fel = 'Hubben gick inte att hämta. Försök igen om en stund.';
      }
      hubbPagar.current = false;
      setHubben({ pagar: false, fel });
    },
    [user, refresh],
  );

  // Siffrorna från hubben hålls färska av sig själva, när appen öppnas och när
  // man kommer tillbaka till den. Det som redan visas står kvar under tiden.
  const kopplat = state.companies.find((c) => c.hubbSynkadAt);
  useEffect(() => {
    if (!ready || !kopplat?.hubbSynkadAt) return;
    const { id, hubbSynkadAt } = kopplat;
    const vidBehov = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - Date.parse(hubbSynkadAt) < HUBB_FARSK) return;
      if (Date.now() - hubbForsok.current < HUBB_PAUS) return;
      void synkaHubben(id);
    };
    vidBehov();
    document.addEventListener('visibilitychange', vidBehov);
    return () => document.removeEventListener('visibilitychange', vidBehov);
  }, [ready, kopplat, synkaHubben]);

  // Ett mål kan ha ändrats av den som driver bolaget tillsammans med en. Det läses om
  // när appen tas fram igen. Går det inte står det gamla kvar, utan felruta.
  const anvandarId = user?.id;
  useEffect(() => {
    if (!anvandarId) return;
    const lasMal = () => {
      const db = dbRef.current;
      if (!db || document.visibilityState !== 'visible') return;
      repo.hamta(db, anvandarId, ['mal']).then((nytt) => setState((innan) => ({ ...innan, ...nytt })), () => {});
    };
    document.addEventListener('visibilitychange', lasMal);
    return () => document.removeEventListener('visibilitychange', lasMal);
  }, [anvandarId]);

  const [inlasning, setInlasning] = useState({ pagar: false, fel: null as string | null, version: 0 });
  const inlaser = useRef(false);
  const uppdateraMarknad = useCallback(async () => {
    if (inlaser.current) return;
    inlaser.current = true;
    safeSet(MARKNAD_LAST, String(Date.now()));
    setInlasning((i) => ({ ...i, pagar: true, fel: null }));
    let fel: string | null = null;
    try {
      const res = await fetch('/api/marknad', { method: 'POST' });
      const svar = (await res.json()) as { message?: string; fel?: string[] };
      if (!res.ok) fel = svar.message ?? 'Listorna gick inte att hämta.';
      else if (svar.fel?.length) fel = `${svar.fel.join(' och ')} gick inte att hämta. De äldre siffrorna visas.`;
    } catch {
      fel = 'Listorna gick inte att hämta. Försök igen om en stund.';
    }
    inlaser.current = false;
    setInlasning((i) => ({ pagar: false, fel, version: i.version + 1 }));
  }, []);

  // En gång om dygnet, även när köptipsen inte öppnas: utan mätpunkter varje
  // vecka går det aldrig att säga om poängen var värd något. Det väntar tills
  // sidan stått klar en stund, så att det aldrig tävlar med det som visas.
  useEffect(() => {
    if (!ready || !user) return;
    const vidBehov = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - Number(safeGet(MARKNAD_LAST) ?? 0) > MARKNAD_FARSK) void uppdateraMarknad();
    };
    const id = setTimeout(vidBehov, MARKNAD_VANTAN);
    document.addEventListener('visibilitychange', vidBehov);
    return () => {
      clearTimeout(id);
      document.removeEventListener('visibilitychange', vidBehov);
    };
  }, [ready, user, uppdateraMarknad]);

  // Skild från läget ovan: annars läser varje vy om så fort en inläsning börjar.
  const lasningar = useMemo(() => {
    const db = () => {
      if (!dbRef.current) throw new Error('Du är inte inloggad.');
      return dbRef.current;
    };
    return {
      uppdatera: uppdateraMarknad,
      lage: async () => lager.lasLage(db()),
      sok: async (s: lager.Sokning, fran: number) => lager.sok(db(), s, fran),
      tips: async () => lager.lasTips(db()),
      sattStatus: async (id: string, status: Tipsstatus) => lager.sattStatus(db(), id, status, today()),
      veckor: async () => lager.lasVeckor(db()),
      facit: async (vecka: string) => lager.lasFacit(db(), vecka),
      fragor: async (papper: string) => lager.lasFragor(db(), papper),
      senasteFragor: async () => lager.senasteFragor(db()),
      raderaFraga: async (id: string) => lager.raderaFraga(db(), id),
    };
  }, [uppdateraMarknad]);
  const jarvis = useMemo<Jarvissamtal>(() => {
    const db = () => {
      if (!dbRef.current) throw new Error('Du är inte inloggad.');
      return dbRef.current;
    };
    return {
      las: async (trad) => lasSamtal(db(), trad),
      senaste: async () => senasteSamtalet(db()),
      radera: async (trad) => raderaSamtal(db(), trad),
      lista: async (sok, fore) => lasBiblioteket(db(), sok, fore),
    };
  }, []);
  const marknad = useMemo<Marknad>(() => ({ ...inlasning, ...lasningar }), [inlasning, lasningar]);

  // Dagens värde, till kurvan under Konton. Väntar tills nya kurser hunnit komma,
  // och skriver bara när något ändrats. Misslyckas det försöker nästa ändring igen.
  const dagensVarde = useMemo(() => {
    const { summa, kanda } = cashPaKonton(state.konton);
    if (state.holdings.length === 0 && kanda === 0) return null;
    return { innehav: summarize(state.holdings, [], valutor.kurser).marketValue, cash: summa };
  }, [state.holdings, state.konton, valutor]);
  const userId = user?.id;
  useEffect(() => {
    if (!ready || !userId || !dagensVarde) return;
    const id = setTimeout(async () => {
      const db = dbRef.current;
      const d = {
        dag: today(),
        innehav: Math.round(dagensVarde.innehav * 100) / 100,
        cash: Math.round(dagensVarde.cash * 100) / 100,
      };
      const gammal = kurvan.current.at(-1);
      if (!db || (gammal?.dag === d.dag && gammal.innehav === d.innehav && gammal.cash === d.cash)) return;
      try {
        await repo.sparaKapitaldag(db, userId, d);
        setState((s) => ({ ...s, kapitalhistorik: [...s.kapitalhistorik.filter((k) => k.dag !== d.dag), d] }));
      } catch (e) {
        console.error('kapitalhistorik', e);
      }
    }, HISTORIK_VANTAN);
    return () => clearTimeout(id);
  }, [ready, userId, dagensVarde]);
  const kurvan = useRef(state.kapitalhistorik);
  kurvan.current = state.kapitalhistorik;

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
        glomFondsvar();
        setState(EMPTY_STATE);
        setUser(null);
        window.location.href = '/login';
      },

      saveReceipt: async (receipt) => {
        const ny = !state.receipts.some((r) => r.id === receipt.id);
        return (await write(['receipts'], (db, uid) => repo.saveReceipt(db, uid, receipt, ny))).ok;
      },

      removeReceipt: async (receipt) => {
        // Kvittot först: misslyckas det ska bilden finnas kvar.
        const utfall = await write(['receipts'], async (db) => {
          await repo.deleteReceipt(db, receipt.id);
          if (receipt.imageKey) await repo.deleteReceiptImage(db, receipt.imageKey);
        });
        return utfall.ok;
      },

      saveBank: async (bank) => {
        return (await write(['banker'], (db, uid) => repo.saveBank(db, uid, bank))).ok;
      },

      removeBank: async (id) => {
        return (await write(['banker', 'konton', 'holdings', 'cashflows'], (db) => repo.deleteBank(db, id))).ok;
      },

      saveKonto: async (konto) => {
        return (await write(['konton'], (db, uid) => repo.saveKonto(db, uid, konto))).ok;
      },

      removeKonto: async (id) => {
        return (await write(['konton', 'holdings', 'cashflows'], (db) => repo.deleteKonto(db, id))).ok;
      },

      setHoldingKonto: async (id, kontoId) => {
        return (await write(['holdings'], (db) => repo.setHoldingKonto(db, id, kontoId))).ok;
      },

      saveHolding: async (holding) => {
        return (await write(['holdings'], (db, uid) => repo.upsertHolding(db, uid, holding))).ok;
      },

      savePrices: async (kurser) => {
        return (
          await write(['holdings'], (db) =>
            Promise.all(kurser.map((k) => repo.updatePrice(db, k.id, k.kurs, k.datum))),
          )
        ).ok;
      },

      removeHolding: async (id) => {
        // Köpen som pekade på innehavet ligger kvar utan det.
        return (await write(['holdings', 'cashflows'], (db) => repo.deleteHolding(db, id))).ok;
      },

      saveCashflow: async (c) => {
        return (await write(['cashflows'], (db, uid) => repo.saveCashflow(db, uid, c))).ok;
      },

      removeCashflow: async (id) => {
        return (await write(['cashflows'], (db) => repo.deleteCashflow(db, id))).ok;
      },

      bokforHandel: async (h, nytt) => {
        return (await write(['holdings', 'cashflows'], (db) => repo.bokforHandel(db, h, nytt))).ok;
      },

      angraHandel: async (id) => {
        return (await write(['holdings', 'cashflows'], (db) => repo.angraHandel(db, id))).ok;
      },

      valutor,
      setValutor: (v) => {
        setValutorState(v);
        safeSet(VALUTANYCKEL, JSON.stringify(v));
      },

      addExercise: async (exercise) => {
        const utfall = await write(['exercises'], (db, uid) => repo.insertExercise(db, uid, exercise));
        return utfall.ok ? utfall.value : null;
      },

      addWorkout: async (workout) => {
        return (await write(['workouts'], (db, uid) => repo.insertWorkout(db, uid, workout))).ok;
      },

      removeWorkout: async (id) => {
        return (await write(['workouts'], (db) => repo.deleteWorkout(db, id))).ok;
      },

      activeCompany,
      setActiveCompany: (id) => {
        setActiveCompanyId(id);
        safeSet(AKTIVT_BOLAG, id);
        // Även som kaka, så att servern ritar rätt bolag från början.
        document.cookie = `${AKTIVT_BOLAG}=${id}; path=/; max-age=31536000; samesite=strict; secure`;
      },

      saveCompany: async (company) => {
        return (await write(['companies'], (db, uid) => repo.upsertCompany(db, uid, company))).ok;
      },

      removeCompany: async (id) => {
        return (await write(['companies', 'deals', 'fixedCosts', 'mal'], (db) => repo.deleteCompany(db, id))).ok;
      },

      marknad,
      jarvis,
      hubben,
      synkaHubben,
      kopplaFranHubben: async (bolag) => {
        const utfall = await write(['companies', 'deals', 'fixedCosts'], (db) => repo.kopplaFranHubben(db, bolag));
        if (utfall.ok) setHubben({ pagar: false, fel: null });
        return utfall.ok;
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
        return (await write(['deals'], (db, uid) => repo.upsertDeal(db, uid, { ...deal, companyId }))).ok;
      },

      removeDeal: async (id) => {
        return (await write(['deals'], (db) => repo.deleteDeal(db, id))).ok;
      },

      importDeals: async (deals) => {
        const utfall = await write(['deals'], (db, uid) => repo.insertDeals(db, uid, deals));
        return utfall.ok ? utfall.value : null;
      },

      removeDeals: async (ids) => {
        return (await write(['deals'], (db) => repo.deleteDeals(db, ids))).ok;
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
        return (await write(['fixedCosts'], (db, uid) => repo.upsertFixedCosts(db, uid, rader))).ok;
      },

      removeFixedCost: async (id) => {
        return (await write(['fixedCosts'], (db) => repo.deleteFixedCost(db, id))).ok;
      },

      saveMal: async (mal) => {
        return (await write(['mal'], (db, uid) => repo.saveMal(db, uid, mal))).ok;
      },

      removeMal: async (id) => {
        return (await write(['mal'], (db) => repo.deleteMal(db, id))).ok;
      },

      saveTanke: async (tanke) => {
        return (await write(['tankar'], (db, uid) => repo.saveTanke(db, uid, tanke))).ok;
      },

      removeTanke: async (id) => {
        return (await write(['tankar'], (db) => repo.deleteTanke(db, id))).ok;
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
    [state, ready, error, loadFailed, reload, user, write, activeCompany, activeCompanyId, valutor, senasteKopia, hubben, synkaHubben, marknad, jarvis],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

/** Så gamla får hubbens siffror bli innan de hämtas om. */
const HUBB_FARSK = 60 * 60_000;
/** Minsta tid mellan automatiska försök, så att en trasig hubb inte frågas om och om igen. */
const HUBB_PAUS = 10 * 60_000;
/** När fonderna och aktierna senast lästes in från den här enheten. */
const MARKNAD_LAST = 'jarvis.marknad';
const MARKNAD_FARSK = 20 * 60 * 60_000;
const MARKNAD_VANTAN = 12_000;
/** Kurserna hämtas när sidan öppnas. Värdet sparas först när de hunnit fram. */
const HISTORIK_VANTAN = 8_000;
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
