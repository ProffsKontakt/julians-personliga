'use client';

import { Block, Button, Sheet } from 'konsta/react';
import { useMemo, useState } from 'react';
import Affarsimport from '@/components/Affarsimport';
import { BarList, ColumnChart } from '@/components/charts';
import Hubben from '@/components/Hubben';
import { CompanyForm, CompanySwitcher } from '@/components/CompanySwitcher';
import { IconPlus } from '@/components/icons';
import Shell from '@/components/Shell';
import { Hinder, RaderaKnapp, SparFel } from '@/components/sparning';
import {
  Chip,
  EmptyState,
  GlassCard,
  Grid,
  Row,
  RuleHeading,
  StatTile,
  Tabs,
} from '@/components/ui';
import {
  businessByMonth,
  isWon,
  pipelineByStatus,
  summarizeBusiness,
  tb,
  tg,
} from '@/lib/analytics';
import { affarstabell } from '@/lib/affarsimport';
import { arManad, bytFran, galler, kostnaderPerManad } from '@/lib/fastakostnader';
import { COST_META, kostnadOkand, STATUS_META } from '@/lib/foretag';
import { laddaNer } from '@/lib/laddaner';
import { useStore } from '@/lib/store';
import { tillCsv } from '@/lib/tabell';
import { talTillText, tolkaTal } from '@/lib/tal';
import {
  COST_CATEGORIES,
  DEAL_STATUSES,
  type CostCategory,
  type Deal,
  type DealStatus,
  type FixedCost,
} from '@/lib/types';
import { kr, monthLabel, monthLongLabel, num, today, uid } from '@/lib/utils';

type View = 'oversikt' | 'affarer' | 'kostnader';

export default function ForetagPage() {
  const {
    state,
    ready,
    activeCompany,
    saveDeal,
    removeDeal,
    saveFixedCosts,
    removeFixedCost,
  } = useStore();
  const [view, setView] = useState<View>('oversikt');
  const [dealOpen, setDealOpen] = useState(false);
  const [editing, setEditing] = useState<Deal | undefined>();
  const [costOpen, setCostOpen] = useState(false);
  const [editingCost, setEditingCost] = useState<FixedCost | undefined>();
  const [bolagOpen, setBolagOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  // Byts efter varje sparad rad, så nästa formulär börjar tomt. Avbryter man
  // ligger det påbörjade kvar.
  const [omgang, setOmgang] = useState(0);

  // Allt på den här skärmen handlar om ett bolag i taget.
  const bolagId = activeCompany?.id;
  const deals = useMemo(
    () => state.deals.filter((d) => d.companyId === bolagId),
    [state.deals, bolagId],
  );
  // Hubbens leads, offerter och förluster räknas i Översikt men listas aldrig.
  const visade = useMemo(() => deals.filter((d) => isWon(d) || d.ursprung !== 'crm'), [deals]);
  const manad = today().slice(0, 7);
  const costs = useMemo(
    () => state.fixedCosts.filter((c) => c.companyId === bolagId),
    [state.fixedCosts, bolagId],
  );
  const fixedCosts = useMemo(() => kostnaderPerManad(costs, manad), [costs, manad]);
  const period = useMemo(
    () => summarizeBusiness(deals, fixedCosts, manad),
    [deals, fixedCosts, manad],
  );
  const totalt = useMemo(() => summarizeBusiness(deals, fixedCosts), [deals, fixedCosts]);
  const manader = useMemo(() => businessByMonth(deals, fixedCosts), [deals, fixedCosts]);

  const tomt = deals.length === 0 && costs.length === 0;

  return (
    <Shell
      title={activeCompany?.namn ?? 'Företag'}
      subtitle={ready ? `${visade.length} affärer · ${kr(totalt.omsattning)} omsatt` : 'Läser…'}
      right={
        <button
          onClick={() => {
            setEditing(undefined);
            setDealOpen(true);
          }}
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
          value={view}
          onChange={setView}
          options={
            [
              ['oversikt', 'Översikt'],
              ['affarer', 'Affärer'],
              ['kostnader', 'Kostnader'],
            ] as const
          }
        />
        <Hubben />
      </Block>

      {tomt && view !== 'kostnader' ? (
        <Block className="!mt-6 !px-4 lg:!px-0">
          <EmptyState
            title={activeCompany ? `Inga affärer i ${activeCompany.namn} än` : 'Inga affärer än'}
            body="Lägg in en affär med värde och rörlig kostnad — material, underentreprenör, installationstid. Täckningsbidraget räknas ut därifrån. Fasta kostnader läggs in under Kostnader och dras av först på resultatraden, för det är den skillnaden som gör TB meningsfullt."
            action={
              <div className="mt-2 flex flex-col gap-2">
                <Button rounded className="btn-tron" onClick={() => setDealOpen(true)}>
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
        <Block className="!mt-0 !mb-0 !px-4 lg:!px-0">
          {view === 'oversikt' && (
            <Oversikt
              period={period}
              totalt={totalt}
              manader={manader}
              deals={deals}
              manad={manad}
            />
          )}
          {view === 'affarer' && (
            <Affarer
              deals={visade}
              onEdit={(d) => {
                setEditing(d);
                setDealOpen(true);
              }}
              onRemove={removeDeal}
              onImport={() => setImportOpen(true)}
              onExport={() =>
                void laddaNer(
                  new File([tillCsv(affarstabell(visade))], `affarer-${today()}.csv`, {
                    type: 'text/csv',
                  }),
                )
              }
            />
          )}
          {view === 'kostnader' && (
            <Kostnader
              costs={costs}
              manad={manad}
              onRemove={removeFixedCost}
              onAdd={() => setCostOpen(true)}
              onEdit={(c) => {
                setEditingCost(c);
                setCostOpen(true);
              }}
            />
          )}
        </Block>
      )}

      <DealForm
        key={editing?.id ?? `ny-${omgang}`}
        opened={dealOpen}
        initial={editing}
        onClose={() => {
          setDealOpen(false);
          setEditing(undefined);
        }}
        onSave={async (d) => {
          if (!(await saveDeal(d))) return false;
          setDealOpen(false);
          setEditing(undefined);
          setOmgang((n) => n + 1);
          return true;
        }}
      />

      <CostForm
        key={editingCost?.id ?? `kostnad-${omgang}`}
        opened={costOpen}
        initial={editingCost}
        onClose={() => {
          setCostOpen(false);
          setEditingCost(undefined);
        }}
        onSave={async (rader) => {
          if (!(await saveFixedCosts(rader))) return false;
          setCostOpen(false);
          setEditingCost(undefined);
          setOmgang((n) => n + 1);
          return true;
        }}
      />

      <Affarsimport opened={importOpen} onClose={() => setImportOpen(false)} />
      <CompanyForm opened={bolagOpen} onClose={() => setBolagOpen(false)} />
    </Shell>
  );
}

/* ------------------------------------------------------------------ */

function Oversikt({
  period,
  totalt,
  manader,
  deals,
  manad,
}: {
  period: ReturnType<typeof summarizeBusiness>;
  totalt: ReturnType<typeof summarizeBusiness>;
  manader: ReturnType<typeof businessByMonth>;
  deals: Deal[];
  manad: string;
}) {
  const pipeline = useMemo(() => pipelineByStatus(deals), [deals]);

  return (
    <>
      <RuleHeading>{monthLongLabel(manad)}</RuleHeading>
      <Grid>
        <GlassCard
          hero
          accent
          className="col-span-2 flex flex-col gap-3 p-5 sm:col-span-4 lg:col-span-6 lg:p-7"
        >
          <span className="micro">Resultat</span>
          <span
            className="tnum text-[38px] leading-[1.02] font-semibold sm:text-[56px]"
            style={{ color: period.resultat >= 0 ? 'var(--accent)' : '#ff6b4a' }}
          >
            {kr(period.resultat)}
          </span>
          <p className="max-w-[46ch] text-[13px] leading-relaxed text-[var(--ink-2)]">
            Täckningsbidrag {kr(period.tb)} minus {kr(period.fastaKostnader)} fasta kostnader.
            {period.ejFakturerat > 0 &&
              ` ${kr(period.ejFakturerat)} är vunnet men ännu inte fakturerat.`}
          </p>
        </GlassCard>

        <StatTile
          label="Omsättning"
          value={kr(period.omsattning)}
          hint={`${period.antalVunna} vunna affärer`}
          emphasis="stor"
          className="col-span-1 sm:col-span-2 lg:col-span-3"
        />
        <StatTile
          label="Täckningsgrad"
          value={period.tg !== undefined ? `${period.tg.toFixed(0)} %` : '–'}
          hint={period.tg === undefined ? 'Kräver omsättning' : `TB ${kr(period.tb)}`}
          emphasis="stor"
          className="col-span-1 sm:col-span-2 lg:col-span-3"
        />
      </Grid>

      <RuleHeading>Hela tiden</RuleHeading>
      <Grid>
        <StatTile
          label="Snittaffär"
          value={totalt.snittaffar !== undefined ? kr(totalt.snittaffar) : '–'}
          hint={totalt.snittaffar === undefined ? 'Inga vunna affärer' : undefined}
          className="col-span-1 sm:col-span-2 lg:col-span-3"
        />
        <StatTile
          label="Vinstfrekvens"
          value={totalt.vinstfrekvens !== undefined ? `${totalt.vinstfrekvens.toFixed(0)} %` : '–'}
          hint={
            totalt.vinstfrekvens === undefined
              ? 'Inga avgjorda affärer'
              : `${totalt.antalVunna} / ${totalt.antalVunna + totalt.antalForlorade}`
          }
          className="col-span-1 sm:col-span-2 lg:col-span-3"
        />
        <StatTile
          label="Säljcykel"
          value={totalt.saljcykelDagar !== undefined ? `${num(totalt.saljcykelDagar)} d` : '–'}
          hint={totalt.saljcykelDagar === undefined ? 'Kräver vunna affärer' : 'Median'}
          className="col-span-1 sm:col-span-2 lg:col-span-3"
        />
        <StatTile
          label="Ej fakturerat"
          value={kr(totalt.ejFakturerat)}
          hint="Vunnet men inte skickat"
          className="col-span-1 sm:col-span-2 lg:col-span-3"
        />
      </Grid>

      <RuleHeading>Pipeline</RuleHeading>
      <GlassCard>
        <BarList
          data={pipeline.map((p) => ({
            label: STATUS_META[p.status].label,
            value: p.value,
            formatted: kr(p.value),
            meta: `${p.count} st`,
          }))}
          emptyLabel="Inga öppna affärer"
        />
        {totalt.pipelineUtanSannolikhet > 0 && (
          <p className="hair-t mt-4 pt-3 text-[12px] leading-relaxed text-[var(--ink-3)]">
            {kr(totalt.pipelineUtanSannolikhet)} av pipelinen saknar satt sannolikhet och ingår
            därför inte i den viktade siffran ({kr(totalt.viktadPipeline)}). En gissad procentsats
            hade sett mer komplett ut och varit mindre sann.
          </p>
        )}
      </GlassCard>

      {manader.length >= 2 && (
        <>
          <RuleHeading>Resultat per månad</RuleHeading>
          <GlassCard>
            <ColumnChart
              data={manader.map((m) => ({ label: monthLabel(m.manad), value: m.resultat }))}
              format={(n) => kr(n)}
            />
          </GlassCard>
        </>
      )}
    </>
  );
}

const FAKTURAFILTER = [
  ['alla', 'Alla'],
  ['vunnen', 'Ej fakturerade'],
  ['fakturerad', 'Fakturerade'],
] as const;

/** Vunna affärer, månad för månad. Det som inte är vunnet syns i pipelinen på Översikt. */
function Affarer({
  deals,
  onEdit,
  onRemove,
  onImport,
  onExport,
}: {
  deals: Deal[];
  onEdit: (d: Deal) => void;
  onRemove: (id: string) => Promise<boolean>;
  onImport: () => void;
  onExport: () => void;
}) {
  const [filter, setFilter] = useState<(typeof FAKTURAFILTER)[number][0]>('alla');

  const vunna = useMemo(
    () => deals.filter((d) => isWon(d) && (filter === 'alla' || d.status === filter)),
    [deals, filter],
  );
  const perManad = useMemo(() => {
    const map = new Map<string, Deal[]>();
    const senastForst = [...vunna].sort((a, b) => (b.stangd ?? '').localeCompare(a.stangd ?? ''));
    for (const d of senastForst) {
      const m = (d.stangd ?? '').slice(0, 7);
      map.set(m, [...(map.get(m) ?? []), d]);
    }
    return [...map.entries()];
  }, [vunna]);
  // Utan det här skulle en offert man lagt in själv inte gå att hitta igen.
  const egnaOvriga = filter === 'alla' ? deals.filter((d) => !isWon(d)) : [];

  const lista = (rader: Deal[]) => (
    <GlassCard className="!p-0 overflow-hidden">
      <ul className="divide-y divide-[var(--hair)]">
        {rader.map((d) => {
          const grad = tg(d);
          return (
            <li key={d.id} className="flex items-center">
              <div className="min-w-0 flex-1">
                <Row
                  onClick={() => onEdit(d)}
                  label={d.titel === d.kund ? d.kund : `${d.kund} · ${d.titel}`}
                  sub={[
                    STATUS_META[d.status].label,
                    `TB ${kr(tb(d))}`,
                    grad !== undefined ? `TG ${grad.toFixed(0)} %` : 'TG saknas',
                    d.stangd ? `stängd ${d.stangd}` : `öppnad ${d.oppnad}`,
                    typeof d.sannolikhet === 'number' ? `${d.sannolikhet} %` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  value={kr(d.varde)}
                />
              </div>
              {/* Hubbens rader kommer tillbaka vid nästa hämtning. */}
              {d.ursprung !== 'crm' && (
                <RaderaKnapp
                  etikett={`Ta bort ${d.titel}`}
                  fraga={`Affären ${d.kund} · ${d.titel} på ${kr(d.varde)} försvinner.`}
                  onRadera={() => onRemove(d.id)}
                />
              )}
            </li>
          );
        })}
      </ul>
    </GlassCard>
  );

  return (
    <>
      <RuleHeading>{vunna.length} vunna</RuleHeading>
      <div className="mb-4 flex gap-1.5">
        {FAKTURAFILTER.map(([f, text]) => (
          <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
            <Chip color={filter === f ? 'var(--accent)' : 'var(--ink-3)'}>{text}</Chip>
          </button>
        ))}
      </div>

      {vunna.length === 0 && (
        <GlassCard>
          <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">
            {filter === 'alla' ? 'Inga vunna affärer än.' : 'Inga vunna affärer här.'}
          </p>
        </GlassCard>
      )}
      {perManad.map(([m, rader]) => (
        <section key={m} className="mb-5">
          <div className="flex items-baseline justify-between px-1 pb-2">
            <h3 className="micro">
              {monthLongLabel(m)} · {rader.length} st
            </h3>
            <span className="tnum text-[13px] font-medium text-[var(--ink-2)]">
              {kr(rader.reduce((a, d) => a + d.varde, 0))}
            </span>
          </div>
          {lista(rader)}
        </section>
      ))}
      {egnaOvriga.length > 0 && (
        <>
          <RuleHeading>Egna, inte vunna</RuleHeading>
          {lista(egnaOvriga)}
        </>
      )}

      <div className="mt-3 flex gap-2">
        <Button rounded outline onClick={onImport}>
          Importera
        </Button>
        <Button rounded outline onClick={onExport} disabled={deals.length === 0}>
          Till Excel
        </Button>
      </div>
    </>
  );
}

function Kostnader({
  costs,
  manad,
  onRemove,
  onAdd,
  onEdit,
}: {
  costs: FixedCost[];
  manad: string;
  onRemove: (id: string) => Promise<boolean>;
  onAdd: () => void;
  onEdit: (c: FixedCost) => void;
}) {
  const summa = costs.filter((c) => galler(c, manad)).reduce((a, c) => a + c.belopp, 0);

  // Avslutade sist: de förklarar gamla resultat men är sällan det man söker.
  const aterkommande = useMemo(() => {
    const avslutad = (c: FixedCost) => Number(!!c.slutar && c.slutar < manad);
    return costs
      .filter((c) => c.aterkommer)
      .sort((a, b) => avslutad(a) - avslutad(b) || b.belopp - a.belopp);
  }, [costs, manad]);

  const enstaka = useMemo(() => {
    const map = new Map<string, FixedCost[]>();
    for (const c of costs) {
      if (!c.aterkommer) map.set(c.manad, [...(map.get(c.manad) ?? []), c]);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [costs]);

  const rad = (c: FixedCost) => (
    <li key={c.id} className="flex items-center">
      <div className="min-w-0 flex-1">
        <Row
          onClick={c.ursprung === 'crm' ? undefined : () => onEdit(c)}
          label={COST_META[c.kategori]}
          sub={[c.aterkommer ? loptid(c, manad) : null, c.note].filter(Boolean).join(' · ')}
          value={kr(c.belopp)}
        />
      </div>
      {c.ursprung !== 'crm' && (
        <RaderaKnapp
          etikett={`Ta bort ${COST_META[c.kategori]}`}
          fraga={
            c.aterkommer
              ? `${COST_META[c.kategori]} ${kr(c.belopp)} försvinner ur alla månader, även ur tidigare resultat. Ska kostnaden bara sluta löpa, öppna den och fyll i en sista månad i stället.`
              : `${COST_META[c.kategori]} ${kr(c.belopp)} för ${monthLabel(c.manad)} försvinner.`
          }
          onRadera={() => onRemove(c.id)}
        />
      )}
    </li>
  );

  return (
    <>
      <RuleHeading
        action={
          <button
            onClick={onAdd}
            className="text-[12px] font-semibold tracking-[0.08em] uppercase"
            style={{ color: 'var(--accent)' }}
          >
            Lägg till
          </button>
        }
      >
        Fasta kostnader
      </RuleHeading>
      {costs.length === 0 ? (
        <GlassCard>
          <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">
            Inga fasta kostnader inlagda. Utan dem är resultatet på översikten lika med
            täckningsbidraget — alltså för högt.
          </p>
        </GlassCard>
      ) : (
        <StatTile label={monthLongLabel(manad)} value={kr(summa)} hint="Dras av på resultatraden" />
      )}

      {aterkommande.length > 0 && (
        <>
          <RuleHeading>Varje månad</RuleHeading>
          <GlassCard className="!p-0 overflow-hidden">
            <ul className="divide-y divide-[var(--hair)]">{aterkommande.map(rad)}</ul>
          </GlassCard>
        </>
      )}

      {enstaka.length > 0 && (
        <>
          <RuleHeading>Enstaka månader</RuleHeading>
          {enstaka.map(([m, rader]) => (
            <div key={m} className="mb-3">
              <div className="flex items-baseline justify-between px-1 pb-2">
                <span className="micro">{monthLabel(m)}</span>
                <span className="tnum text-[13px] font-medium text-[var(--ink-2)]">
                  {kr(rader.reduce((a, c) => a + c.belopp, 0))}
                </span>
              </div>
              <GlassCard className="!p-0 overflow-hidden">
                <ul className="divide-y divide-[var(--hair)]">{rader.map(rad)}</ul>
              </GlassCard>
            </div>
          ))}
        </>
      )}
    </>
  );
}

function loptid(c: FixedCost, manad: string): string {
  const start = `${c.manad > manad ? 'börjar' : 'från'} ${monthLabel(c.manad)}`;
  if (!c.slutar) return start;
  return `${start} · ${c.slutar < manad ? 'slutade' : 'till och med'} ${monthLabel(c.slutar)}`;
}

/* ------------------------------------------------------------------ */
/* Formulär                                                            */
/* ------------------------------------------------------------------ */

function DealForm({
  opened,
  initial,
  onClose,
  onSave,
}: {
  opened: boolean;
  initial?: Deal;
  onClose: () => void;
  onSave: (d: Deal) => Promise<boolean>;
}) {
  const [kund, setKund] = useState(initial?.kund ?? '');
  const [titel, setTitel] = useState(initial?.titel ?? '');
  const [status, setStatus] = useState<DealStatus>(initial?.status ?? 'offert');
  const [varde, setVarde] = useState(initial ? talTillText(initial.varde) : '');
  const [kostnad, setKostnad] = useState(initial ? talTillText(initial.rorligKostnad) : '');
  const [sannolikhet, setSannolikhet] = useState(
    typeof initial?.sannolikhet === 'number' ? String(initial.sannolikhet) : '',
  );
  // Null = orört. Dagens datum räknas ut vid visning, för formuläret ligger
  // monterat så länge appen är öppen och skulle annars minnas gårdagen.
  const [valdOppnad, setOppnad] = useState<string | null>(initial?.oppnad ?? null);
  const [valdStangd, setStangd] = useState<string | null>(initial?.stangd ?? null);
  const oppnad = valdOppnad ?? today();
  const stangd = valdStangd ?? today();
  const [kalla, setKalla] = useState(initial?.kalla ?? '');

  const avgjord = !STATUS_META[status].oppen;
  const [sparar, setSparar] = useState(false);
  const [misslyckades, setMisslyckades] = useState(false);

  const tolkatVarde = tolkaTal(varde);
  const tolkadKostnad = kostnad.trim() === '' ? 0 : tolkaTal(kostnad);
  const chans = sannolikhet.trim() === '' ? undefined : tolkaTal(sannolikhet);
  const v = tolkatVarde ?? 0;
  const k = tolkadKostnad ?? 0;
  const bidrag = v - k;
  const grad = v > 0 ? (bidrag / v) * 100 : undefined;
  // Hubben äger sina affärer. Sparas en här skrivs ändringen över vid nästa
  // hämtning, och användaren tror att något ändrats.
  const franCrm = initial?.ursprung === 'crm';

  // Första skälet till att det inte går att spara, i den ordning fälten står.
  const hinder =
    kund.trim() === ''
      ? 'Fyll i kund.'
      : titel.trim() === ''
        ? 'Fyll i vad affären gäller.'
        : varde.trim() === ''
          ? 'Fyll i värdet.'
          : tolkatVarde === undefined
            ? `Värdet "${varde}" går inte att tolka. Skriv till exempel 120 000 eller 1250,50.`
            : tolkatVarde <= 0
              ? 'Värdet måste vara större än noll.'
              : tolkadKostnad === undefined || tolkadKostnad < 0
                ? `Kostnaden "${kostnad}" går inte att tolka. Skriv till exempel 45 000.`
                : sannolikhet.trim() !== '' &&
                    (chans === undefined || !Number.isInteger(chans) || chans < 0 || chans > 100)
                  ? 'Sannolikheten ska vara ett heltal mellan 0 och 100.'
                  : oppnad === ''
                    ? 'Fyll i när affären öppnades.'
                    : avgjord && (stangd === '' || stangd < oppnad)
                      ? 'Stängningsdatumet måste vara samma dag som öppningen eller senare.'
                      : null;
  const giltig = !franCrm && hinder === null;

  async function spara() {
    setSparar(true);
    setMisslyckades(false);
    const ok = await onSave({
      id: initial?.id ?? uid('d'),
      // Tomt companyId → butiken fyller i det aktiva bolaget.
      companyId: initial?.companyId ?? '',
      ursprung: initial?.ursprung ?? 'manuell',
      externId: initial?.externId,
      synkadAt: initial?.synkadAt,
      kund: kund.trim(),
      titel: titel.trim(),
      status,
      varde: v,
      rorligKostnad: k,
      sannolikhet: chans,
      oppnad,
      // Databasen kräver att stängningsdatum följer status — skicka aldrig
      // ett datum för en affär som fortfarande är öppen.
      stangd: avgjord ? stangd : undefined,
      kalla: kalla.trim() || undefined,
      note: initial?.note,
      createdAt: initial?.createdAt ?? new Date().toISOString(),
    });
    setSparar(false);
    setMisslyckades(!ok);
  }

  return (
    <Sheet opened={opened} onBackdropClick={onClose} className="max-h-[92vh] overflow-auto pb-safe">
      <div className="p-4">
        <div className="mx-auto mb-4 h-1 w-9 rounded-full bg-white/25" />
        <h2 className="text-[20px] font-semibold text-white">
          {initial ? 'Ändra affär' : 'Ny affär'}
        </h2>

        {franCrm && (
          <p className="mt-2 rounded-[var(--r-well)] bg-[rgb(var(--accent-rgb)/0.1)] px-3 py-2 text-[13px] leading-relaxed text-[var(--ink-2)]">
            Hämtad från hubben. Ändringar görs där.
            {kostnadOkand(initial) && ' Kostnaden räknas fram när affären är vunnen.'}
            {initial.note && ` ${initial.note}`}
          </p>
        )}

        <div className="mt-4 flex flex-col gap-3">
          <Falt label="Kund" value={kund} onChange={setKund} placeholder="Bostadsrättsförening X" />
          <Falt
            label="Vad"
            value={titel}
            onChange={setTitel}
            placeholder="Laddstolpar, 12 platser"
          />

          <div>
            <span className="micro">Status</span>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {DEAL_STATUSES.map((s) => (
                <button key={s} onClick={() => setStatus(s)} type="button">
                  <Chip color={status === s ? 'var(--accent)' : 'var(--ink-3)'}>
                    {STATUS_META[s].label}
                  </Chip>
                </button>
              ))}
            </div>
            <p className="mt-2 text-[12px] text-[var(--ink-3)]">{STATUS_META[status].hint}</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Falt
              label="Värde (ex moms)"
              value={varde}
              onChange={setVarde}
              numerisk
              placeholder="0"
            />
            <Falt
              label="Rörlig kostnad"
              value={kostnad}
              onChange={setKostnad}
              numerisk
              placeholder="0"
            />
          </div>

          {v > 0 && !(initial && kostnadOkand(initial)) && (
            <div className="well flex items-baseline justify-between px-4 py-3">
              <span className="text-[13px] text-[var(--ink-2)]">Täckningsbidrag</span>
              <span className="tnum text-[15px] font-semibold text-white">
                {kr(bidrag)}
                {grad !== undefined && (
                  <span className="ml-2 text-[13px] font-normal text-[var(--ink-2)]">
                    {grad.toFixed(0)} %
                  </span>
                )}
              </span>
            </div>
          )}

          {k > v && v > 0 && (
            <p className="text-[12px] leading-relaxed text-[#ff6b4a]">
              Den rörliga kostnaden är högre än värdet. Går affären verkligen med förlust, lägg in
              den — men kolla siffrorna först.
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Falt label="Öppnad" value={oppnad} onChange={setOppnad} typ="date" />
            {avgjord && <Falt label="Stängd" value={stangd} onChange={setStangd} typ="date" />}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Falt
              label="Sannolikhet %"
              value={sannolikhet}
              onChange={setSannolikhet}
              numerisk
              placeholder="lämna tom"
            />
            <Falt label="Källa" value={kalla} onChange={setKalla} placeholder="rekommendation" />
          </div>

          {!avgjord && sannolikhet.trim() === '' && (
            <p className="text-[12px] leading-relaxed text-[var(--ink-3)]">
              Utan sannolikhet räknas affären in i pipelinen men inte i den viktade siffran. Det är
              med flit — en gissad procentsats ser mer komplett ut och är mindre sann.
            </p>
          )}
        </div>

        {!franCrm && <Hinder text={hinder} />}
        {misslyckades && <SparFel />}

        <div className="sticky bottom-0 -mx-4 mt-5 flex gap-2 border-t-[0.5px] border-[var(--hair)] px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sheet-footer">
          <Button rounded outline onClick={onClose} className="flex-1">
            Avbryt
          </Button>
          <Button rounded onClick={() => void spara()} disabled={!giltig || sparar} className="btn-tron flex-[2]">
            {sparar ? 'Sparar…' : 'Spara'}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

function CostForm({
  opened,
  initial,
  onClose,
  onSave,
}: {
  opened: boolean;
  initial?: FixedCost;
  onClose: () => void;
  onSave: (rader: FixedCost[]) => Promise<boolean>;
}) {
  const [aterkommer, setAterkommer] = useState(initial?.aterkommer ?? true);
  const [valdManad, setManad] = useState<string | null>(initial?.manad ?? null);
  const manad = valdManad ?? today().slice(0, 7);
  const [slutar, setSlutar] = useState(initial?.slutar ?? '');
  const [kategori, setKategori] = useState<CostCategory>(initial?.kategori ?? 'lokal');
  const [belopp, setBelopp] = useState(initial ? talTillText(initial.belopp) : '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [rattelse, setRattelse] = useState(false);
  const [valdFran, setFran] = useState<string | null>(null);

  const [sparar, setSparar] = useState(false);
  const [misslyckades, setMisslyckades] = useState(false);

  const b = tolkaTal(belopp) ?? 0;

  // Ett nytt belopp på en löpande kostnad är tvetydigt: höjd hyra, eller
  // felskrivet från början? Bara användaren vet, så vi frågar.
  const nyttBelopp = !!initial?.aterkommer && aterkommer && b > 0 && b !== initial.belopp;
  const nu = today().slice(0, 7);
  const fran = valdFran ?? nu;
  const byter = nyttBelopp && !rattelse;

  const hinder = !arManad(manad)
    ? 'Välj månad, till exempel 2026-01.'
    : aterkommer && slutar !== '' && !arManad(slutar)
      ? 'Sista månaden går inte att tolka. Skriv till exempel 2026-12 eller lämna tomt.'
      : aterkommer && slutar !== '' && slutar < manad
        ? 'Sista månaden kan inte ligga före den första.'
        : belopp.trim() === ''
          ? 'Fyll i beloppet.'
          : b <= 0
            ? `Beloppet "${belopp}" går inte att spara. Skriv till exempel 12 500.`
            : byter && !arManad(fran)
              ? 'Välj från vilken månad det nya beloppet gäller.'
              : byter && fran <= manad
                ? `Kostnaden börjar ${monthLabel(manad)}. Välj en senare månad för det nya beloppet, eller "Alla månader".`
                : byter && slutar !== '' && fran > slutar
                  ? 'Det nya beloppet börjar gälla efter den sista månaden.'
                  : null;

  async function spara() {
    setSparar(true);
    setMisslyckades(false);
    const rad: FixedCost = {
      id: initial?.id ?? crypto.randomUUID(),
      // Tomt companyId → butiken fyller i det aktiva bolaget.
      companyId: initial?.companyId ?? '',
      manad,
      aterkommer,
      slutar: aterkommer && slutar !== '' ? slutar : undefined,
      kategori,
      belopp: b,
      note: note.trim() || undefined,
      createdAt: initial?.createdAt ?? new Date().toISOString(),
    };
    const ok = await onSave(
      byter && initial ? bytFran(initial, rad, fran, crypto.randomUUID()) : [rad],
    );
    setSparar(false);
    setMisslyckades(!ok);
  }

  return (
    <Sheet opened={opened} onBackdropClick={onClose} className="max-h-[88vh] overflow-auto pb-safe">
      <div className="p-4">
        <div className="mx-auto mb-4 h-1 w-9 rounded-full bg-white/25" />
        <h2 className="text-[20px] font-semibold text-white">
          {initial ? 'Ändra fast kostnad' : 'Fast kostnad'}
        </h2>
        <p className="mt-1 text-[13px] leading-relaxed text-[var(--ink-2)]">
          Kostnader som löper oavsett om något säljs. De dras av på resultatraden, inte från
          täckningsbidraget.
        </p>

        <div className="mt-4 flex flex-col gap-3">
          <Val
            label="Löper"
            value={aterkommer}
            onChange={setAterkommer}
            options={[
              [true, 'Varje månad'],
              [false, 'Bara en månad'],
            ]}
          />

          <div className="grid grid-cols-2 gap-3">
            <Falt
              label={aterkommer ? 'Från och med' : 'Månad'}
              value={manad}
              onChange={setManad}
              typ="month"
            />
            {aterkommer && (
              <Falt label="Sista månad (valfri)" value={slutar} onChange={setSlutar} typ="month" />
            )}
          </div>

          <Val
            label="Kategori"
            value={kategori}
            onChange={setKategori}
            options={COST_CATEGORIES.map((c) => [c, COST_META[c]] as const)}
          />

          <Falt
            label={aterkommer ? 'Belopp per månad' : 'Belopp'}
            value={belopp}
            onChange={setBelopp}
            numerisk
            placeholder="0"
          />

          {nyttBelopp && (
            <div className="well flex flex-col gap-3 px-4 py-3">
              <Val
                label="Det nya beloppet gäller"
                value={rattelse}
                onChange={setRattelse}
                options={[
                  [false, 'Från en viss månad'],
                  [true, 'Alla månader'],
                ]}
              />
              {rattelse ? (
                <p className="text-[12px] leading-relaxed text-[var(--ink-3)]">
                  Tidigare månaders resultat räknas om. Välj det här om beloppet var fel från början.
                </p>
              ) : (
                <Falt label="Nytt belopp från" value={fran} onChange={setFran} typ="month" />
              )}
            </div>
          )}

          <Falt label="Anteckning" value={note} onChange={setNote} placeholder="valfritt" />
        </div>

        <Hinder text={hinder} />
        {misslyckades && <SparFel />}

        <div className="sticky bottom-0 -mx-4 mt-5 flex gap-2 border-t-[0.5px] border-[var(--hair)] px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sheet-footer">
          <Button rounded outline onClick={onClose} className="flex-1">
            Avbryt
          </Button>
          <Button
            rounded
            disabled={hinder !== null || sparar}
            className="btn-tron flex-[2]"
            onClick={() => void spara()}
          >
            {sparar ? 'Sparar…' : 'Spara'}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

/** Ett val bland några få, som en rad brickor. */
function Val<T extends string | boolean>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: readonly (readonly [T, string])[];
}) {
  return (
    <div role="group" aria-label={label}>
      <span className="micro">{label}</span>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {options.map(([v, text]) => (
          <button key={text} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
            <Chip color={v === value ? 'var(--accent)' : 'var(--ink-3)'}>{text}</Chip>
          </button>
        ))}
      </div>
    </div>
  );
}

function Falt({
  label,
  value,
  onChange,
  placeholder,
  numerisk = false,
  typ,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  numerisk?: boolean;
  typ?: string;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="micro">{label}</span>
      <input
        type={typ ?? 'text'}
        inputMode={numerisk ? 'decimal' : undefined}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="field px-3.5 py-2.5 text-[16px]"
      />
    </label>
  );
}
