'use client';

import { Block, Button } from 'konsta/react';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import Affarsimport from '@/components/Affarsimport';
import { CompanyForm, CompanySwitcher } from '@/components/CompanySwitcher';
import Hubben from '@/components/Hubben';
import { IconPlus } from '@/components/icons';
import Shell from '@/components/Shell';
import { EmptyState, Tabs } from '@/components/ui';
import { isWon, summarizeBusiness } from '@/lib/analytics';
import { flyttaManad, kostnaderPerManad } from '@/lib/fastakostnader';
import { useStore } from '@/lib/store';
import type { Deal, FixedCost } from '@/lib/types';
import { kr, today } from '@/lib/utils';
import DealForm from './DealForm';

const LANKAR = {
  oversikt: '/foretag',
  mal: '/foretag/mal',
  affarer: '/foretag/affarer',
  analys: '/foretag/analys',
  kostnader: '/foretag/kostnader',
} as const;
type Vy = keyof typeof LANKAR;

interface Foretag {
  /** Allt i det aktiva bolaget, även hubbens leads, offerter och förluster. */
  deals: Deal[];
  /** Det som får listas: vunnet, och det som är inlagt för hand. */
  visade: Deal[];
  costs: FixedCost[];
  /** De fasta kostnaderna utvecklade till en rad per månad. */
  fixedCosts: FixedCost[];
  /** Innevarande månad. */
  manad: string;
  /** Månader det finns siffror för, senaste först. */
  manader: string[];
  /** Periodvalet följer med mellan flikarna. `null`: sidan bestämmer. */
  vald: string | null;
  setVald: (v: string) => void;
  /** Öppnar formuläret, tomt eller för en handskriven affär. */
  oppnaAffar: (d?: Deal) => void;
  importera: () => void;
}

const Sammanhang = createContext<Foretag | null>(null);

export function useForetag(): Foretag {
  const v = useContext(Sammanhang);
  if (!v) throw new Error('useForetag kräver Ram');
  return v;
}

/** Det som är gemensamt för sidorna under /foretag. Ligger i layouten och står kvar när man byter flik. */
export default function Ram({ children }: { children: ReactNode }) {
  const { state, ready, activeCompany, saveDeal } = useStore();
  const vag = usePathname();
  const vy = (Object.keys(LANKAR) as Vy[]).find((v) => LANKAR[v] === vag) ?? 'oversikt';

  const [dealOpen, setDealOpen] = useState(false);
  const [editing, setEditing] = useState<Deal | undefined>();
  const [bolagOpen, setBolagOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [vald, setVald] = useState<string | null>(null);
  // Byts efter varje sparad rad, så nästa formulär börjar tomt. Avbryter man
  // ligger det påbörjade kvar.
  const [omgang, setOmgang] = useState(0);

  // Allt här handlar om ett bolag i taget.
  const bolagId = activeCompany?.id;
  const manad = today().slice(0, 7);
  const underlag = useMemo(() => {
    const deals = state.deals.filter((d) => d.companyId === bolagId);
    const costs = state.fixedCosts.filter((c) => c.companyId === bolagId);
    const fixedCosts = kostnaderPerManad(costs, manad);
    const kanda = [
      manad,
      ...deals.flatMap((d) => (d.stangd ? [d.stangd.slice(0, 7)] : [])),
      ...fixedCosts.map((c) => c.manad),
    ].sort();
    const manader: string[] = [];
    // Utan luckor, så att pilarna alltid går till månaden intill.
    for (let m = kanda[kanda.length - 1]; m >= kanda[0]; m = flyttaManad(m, -1)) manader.push(m);
    return {
      deals,
      visade: deals.filter((d) => isWon(d) || d.ursprung !== 'crm'),
      costs,
      fixedCosts,
      manader,
      omsatt: summarizeBusiness(deals, fixedCosts).omsattning,
    };
  }, [state.deals, state.fixedCosts, bolagId, manad]);

  const oppnaAffar = (d?: Deal) => {
    setEditing(d);
    setDealOpen(true);
  };
  const stang = () => {
    setDealOpen(false);
    setEditing(undefined);
  };
  const tomt = underlag.deals.length === 0 && underlag.costs.length === 0;

  return (
    <Shell
      title={activeCompany?.namn ?? 'Företag'}
      subtitle={ready ? `${underlag.visade.length} affärer · ${kr(underlag.omsatt)} omsatt` : 'Läser…'}
      right={
        <button
          onClick={() => oppnaAffar()}
          className="p-2"
          style={{ color: 'var(--accent)' }}
          aria-label="Lägg till affär"
        >
          <IconPlus className="w-6 h-6" />
        </button>
      }
    >
      <Block className="!mt-3 !mb-0 !px-4 lg:!px-0">
        <div className="mb-3">
          <CompanySwitcher onNytt={() => setBolagOpen(true)} />
        </div>
        <Tabs
          value={vy}
          lankar={LANKAR}
          options={
            [
              ['oversikt', 'Översikt'],
              ['mal', 'Mål'],
              ['affarer', 'Affärer'],
              ['analys', 'Analys'],
              ['kostnader', 'Kostnader'],
            ] as const
          }
        />
        <Hubben />
      </Block>

      {tomt && vy !== 'kostnader' && vy !== 'mal' ? (
        <Block className="!mt-6 !px-4 lg:!px-0">
          <EmptyState
            title={activeCompany ? `Inga affärer i ${activeCompany.namn} än` : 'Inga affärer än'}
            body="Lägg in en affär med värde och rörlig kostnad — material, underentreprenör, installationstid. Täckningsbidraget räknas ut därifrån. Fasta kostnader läggs in under Kostnader och dras av först på resultatraden, för det är den skillnaden som gör TB meningsfullt."
            action={
              <div className="mt-2 flex flex-col gap-2">
                <Button rounded className="btn-tron" onClick={() => oppnaAffar()}>
                  Lägg in första affären
                </Button>
                <Button rounded outline onClick={() => setImportOpen(true)}>
                  Importera från CRM eller Excel
                </Button>
              </div>
            }
          />
        </Block>
      ) : (
        <Sammanhang.Provider
          value={{ ...underlag, manad, vald, setVald, oppnaAffar, importera: () => setImportOpen(true) }}
        >
          {children}
        </Sammanhang.Provider>
      )}

      <DealForm
        key={editing?.id ?? `ny-${omgang}`}
        opened={dealOpen}
        initial={editing}
        onClose={stang}
        onSave={async (d) => {
          if (!(await saveDeal(d))) return false;
          stang();
          setOmgang((n) => n + 1);
          return true;
        }}
      />
      <Affarsimport opened={importOpen} onClose={() => setImportOpen(false)} />
      <CompanyForm opened={bolagOpen} onClose={() => setBolagOpen(false)} />
    </Shell>
  );
}
