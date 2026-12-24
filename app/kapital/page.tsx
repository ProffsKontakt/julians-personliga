'use client';

import { Block, Button } from 'konsta/react';
import { useEffect, useMemo, useState } from 'react';
import { BarList } from '@/components/charts';
import Bevakning from '@/components/Bevakning';
import HoldingForm from '@/components/HoldingForm';
import { IconPlus, IconWarning } from '@/components/icons';
import { Handelsark, type Handelsval } from '@/components/Handelsark';
import { Kassaflodesark, type Utkast } from '@/components/Kassafloden';
import { Kontoark, Kontovy, type Kontoarksval } from '@/components/Konton';
import Omvarld from '@/components/Omvarld';
import TipsLank from '@/components/marknad/TipsLank';
import Shell from '@/components/Shell';
import { RaderaKnapp } from '@/components/sparning';
import { Chip, EmptyState, GlassCard, Row, SectionTitle, StatTile, Tabs } from '@/components/ui';
import { concentrationWarnings, exposureBy, summarize, toSek, valuate } from '@/lib/analytics';
import { arFond, genomlysPortfolj } from '@/lib/exponering';
import { useFondinnehav } from '@/lib/fondsvar';
import { bankFor, cashPaKonton, kontonamn, kontotext, type Cash } from '@/lib/konton';
import { useKurser } from '@/lib/kurser';
import { avkastning } from '@/lib/sparande';
import { useStore } from '@/lib/store';
import { talTillText } from '@/lib/tal';
import type { CashFlow, Holding } from '@/lib/types';
import { kr, pct, today } from '@/lib/utils';

type View = 'portfolj' | 'konton' | 'exponering' | 'bevakning' | 'briefing';

export default function KapitalPage() {
  const { state, ready, saveHolding, removeHolding, bokforHandel, valutor } = useStore();
  const fx = valutor.kurser;
  const kursfel = useKurser();
  const [view, setView] = useState<View>('portfolj');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Holding | undefined>();
  // Byts efter varje sparat innehav, så nästa formulär börjar tomt.
  const [omgang, setOmgang] = useState(0);
  const [flode, setFlode] = useState<CashFlow | Utkast | null | undefined>();
  const [handel, setHandel] = useState<Handelsval | undefined>();
  const [sok, setSok] = useState('');
  const [kontoark, setKontoark] = useState<Kontoarksval | undefined>();

  // Lägesrapporten länkar till en flik, och ett köptips till ett nytt innehav.
  useEffect(() => {
    const fraga = new URLSearchParams(window.location.search);
    if (fraga.get('vy') === 'konton') setView('konton');
    const papper = fraga.get('kop');
    if (papper) {
      setSok(papper);
      setOmgang((n) => n + 1);
      setFormOpen(true);
    }
    if (fraga.size > 0) window.history.replaceState(null, '', '/kapital');
  }, []);

  const holdings = state.holdings;
  const fondsvar = useFondinnehav(holdings, ready);
  const summary = useMemo(
    () => summarize(holdings, state.cashflows, fx),
    [holdings, state.cashflows, fx],
  );
  const valuations = useMemo(
    () => valuate(holdings, fx).sort((a, b) => b.marketValue - a.marketValue),
    [holdings, fx],
  );
  const cash = useMemo(() => cashPaKonton(state.konton), [state.konton]);
  const warnings = useMemo(() => concentrationWarnings(holdings, fx), [holdings, fx]);

  async function handleSave(holding: Holding, kop?: { date: string; amount: number }) {
    const ok = kop
      ? await bokforHandel(
          {
            ...kop,
            id: crypto.randomUUID(),
            type: 'kop',
            antal: holding.quantity,
            account: holding.account,
            kontoId: holding.kontoId,
            vaxelkurs: toSek(1, holding.currency, fx),
            skapad: new Date().toISOString(),
          },
          holding,
        )
      : await saveHolding(holding);
    if (!ok) return false;
    setSok('');
    setFormOpen(false);
    setEditing(undefined);
    setOmgang((n) => n + 1);
    return true;
  }

  return (
    <Shell
      title="Kapital"
      subtitle={ready ? `${holdings.length} innehav · ${kr(summary.marketValue + cash.summa)}` : 'Läser…'}
      right={
        <button
          onClick={() => {
            setEditing(undefined);
            setFormOpen(true);
          }}
          className="p-2 text-[var(--accent)]"
          aria-label="Lägg till innehav"
        >
          <IconPlus className="w-6 h-6" />
        </button>
      }
    >
      <Block className="!mt-3 !mb-0">
        <Tabs
          value={view}
          onChange={setView}
          options={
            [
              ['portfolj', 'Portfölj'],
              ['konton', 'Konton'],
              ['exponering', 'Exponering'],
              ['bevakning', 'Bolagen'],
              ['briefing', 'Omvärlden'],
            ] as const
          }
        />
      </Block>

      {view === 'konton' ? (
        <Kontovy valuations={valuations} summary={summary} onOppna={setKontoark} onFlode={setFlode} />
      ) : holdings.length === 0 ? (
        <Block className="!mt-6 space-y-3">
          {cash.kanda > 0 && <StatTile label="Cash" value={kr(cash.summa)} hint="På dina konton" />}
          <EmptyState
            title="Tom portfölj"
            body="Lägg in aktier, fonder och ETF:er med antal och GAV. Kurs är valfri — utan den värderas innehavet till anskaffningsvärde, och appen säger det rakt ut i stället för att visa en påhittad siffra."
            action={
              <Button rounded onClick={() => setFormOpen(true)} className="btn-tron mt-2">
                Lägg till första innehavet
              </Button>
            }
          />
          <TipsLank />
        </Block>
      ) : view === 'portfolj' ? (
        <Portfolio
          summary={summary}
          cash={cash}
          onKonton={() => setView('konton')}
          valuations={valuations}
          warnings={warnings}
          kursfel={kursfel}
          onEdit={(h) => {
            setEditing(h);
            setFormOpen(true);
          }}
          onRemove={removeHolding}
        />
      ) : view === 'exponering' ? (
        <Exposure holdings={holdings} fondsvar={fondsvar} />
      ) : view === 'bevakning' ? (
        <Bevakning holdings={holdings} />
      ) : (
        <Omvarld />
      )}

      <HoldingForm
        key={editing?.id ?? `ny-${omgang}`}
        opened={formOpen}
        initial={editing}
        onClose={() => {
          setFormOpen(false);
          setEditing(undefined);
        }}
        onSave={handleSave}
        sok={sok}
        onHandel={(typ, holding) => {
          setFormOpen(false);
          setEditing(undefined);
          setHandel({ typ, holding });
        }}
      />
      <Handelsark val={handel} onClose={() => setHandel(undefined)} />
      <Kassaflodesark rad={flode} onClose={() => setFlode(undefined)} />
      <Kontoark val={kontoark} onClose={() => setKontoark(undefined)} />
    </Shell>
  );
}

/* ------------------------------------------------------------------ */

function Portfolio({
  summary,
  cash,
  onKonton,
  valuations,
  warnings,
  kursfel,
  onEdit,
  onRemove,
}: {
  summary: ReturnType<typeof summarize>;
  cash: Cash;
  onKonton: () => void;
  valuations: ReturnType<typeof valuate>;
  warnings: string[];
  kursfel: string | null;
  onEdit: (h: Holding) => void;
  onRemove: (id: string) => Promise<boolean>;
}) {
  const { state, valutor } = useStore();
  const utland = valuations.some((v) => v.holding.currency !== 'SEK');
  const egna = avkastning(summary, cash, state.cashflows, today());
  const okopplade = valuations.map((v) => v.holding).filter((h) => arFond(h) && !h.isin);

  return (
    <Block className="!mt-0 space-y-0">
      <SectionTitle>Ställning</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        {cash.kanda > 0 && (
          <StatTile
            label="Totalt"
            value={kr(summary.marketValue + cash.summa)}
            hint={`Varav cash ${kr(cash.summa)}${cash.okanda > 0 ? `. ${cash.okanda} ${cash.okanda === 1 ? 'konto' : 'konton'} saknar insättningar` : ''}`}
            className="col-span-2"
          />
        )}
        <StatTile
          label="Marknadsvärde"
          value={kr(summary.marketValue)}
          hint={`Anskaffat ${kr(summary.costBasis)}`}
        />
        <StatTile
          label="Orealiserat"
          value={kr(summary.gain)}
          delta={pct(summary.gainPct)}
          tone={summary.gain >= 0 ? 'up' : 'down'}
        />
        {egna.stammer && (
          <StatTile
            label="Vinst på insatta pengar"
            value={kr(egna.vinst)}
            delta={egna.procent === undefined ? undefined : pct(egna.procent)}
            tone={egna.vinst >= 0 ? 'up' : 'down'}
            hint={`${kr(egna.insatt)} insatt`}
            className="col-span-2"
          />
        )}
      </div>

      {cash.kanda === 0 && (
        <button
          type="button"
          onClick={onKonton}
          className="w-full px-1 pt-3 text-left text-[13px] font-medium text-[var(--accent)]"
        >
          Har du cash på ett konto? Lägg in kontot under Konton
        </button>
      )}

      {summary.unpricedCount > 0 && (
        <GlassCard className="mt-3 flex items-start gap-3">
          <IconWarning className="w-5 h-5 shrink-0 text-[#ff6b4a]" />
          <p className="text-[14px] leading-relaxed text-white/70">
            {summary.unpricedCount} innehav saknar kurs och räknas till anskaffningsvärde. Det gör
            att {(summary.staleShare * 100).toFixed(0)} % av marknadsvärdet ovan är en placeholder,
            inte en marknadsvärdering.
          </p>
        </GlassCard>
      )}

      <div className="pt-3">
        <TipsLank />
      </div>

      {kursfel && <p className="px-1 pt-3 text-[12px] text-[var(--ink-2)]">{kursfel}</p>}
      {utland && (
        <p className="px-1 pt-3 text-[12px] leading-relaxed text-[var(--ink-3)]">
          Omräknat med {valutor.kalla === 'ECB' ? 'ECB:s' : 'Riksbankens'} kurser {valutor.datum}. Vinsten på utländska innehav är utan
          valutans egen upp- eller nedgång.
        </p>
      )}

      {okopplade.length > 0 && (
        <GlassCard className="mt-3 space-y-3">
          <p className="text-[14px] leading-relaxed text-white/70">
            {okopplade.length === 1 ? 'En fond är' : `${okopplade.length} fonder är`} inte kopplade
            till en riktig fond. Då uppdateras inte kursen, och sektor och land blir okända.
          </p>
          <Button rounded outline onClick={() => onEdit(okopplade[0])}>
            Koppla {okopplade[0].name}
          </Button>
        </GlassCard>
      )}

      <SectionTitle>Innehav</SectionTitle>
      <GlassCard className="!p-0 overflow-hidden">
        <ul className="divide-y divide-[var(--hair)]">
          {valuations.map((v) => (
            <li key={v.holding.id} className="flex items-center">
              <div className="min-w-0 flex-1">
                <Row
                  onClick={() => onEdit(v.holding)}
                  label={v.holding.name}
                  sub={[
                    v.holding.ticker,
                    `${talTillText(v.holding.quantity)} × ${talTillText(v.holding.avgCost)} ${v.holding.currency}`,
                    kontotext(v.holding, state.banker, state.konton),
                    v.hasPrice
                      ? v.holding.lastPriceAt && `kurs ${new Date(v.holding.lastPriceAt).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', timeZone: 'Europe/Stockholm' })}`
                      : 'ingen kurs',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  value={
                    <span className="flex flex-col items-end">
                      <span>{kr(v.marketValue)}</span>
                      {v.hasPrice && (
                        <span
                          className={`text-[12px] ${
                            v.gain >= 0 ? 'text-[var(--accent)]' : 'text-[#ff6b4a]'
                          }`}
                        >
                          {pct(v.gainPct)}
                        </span>
                      )}
                    </span>
                  }
                />
              </div>
              <RaderaKnapp
                etikett={`Ta bort ${v.holding.name}`}
                fraga={`Innehavet ${v.holding.name} värt ${kr(v.marketValue)} försvinner ur portföljen.`}
                onRadera={() => onRemove(v.holding.id)}
              />
            </li>
          ))}
        </ul>
      </GlassCard>

      {warnings.length > 0 && (
        <>
          <SectionTitle>Vad som sticker ut</SectionTitle>
          <div className="space-y-3">
            {warnings.map((warning, i) => (
              <GlassCard key={i} className="flex items-start gap-3">
                <IconWarning className="w-5 h-5 shrink-0 text-[#ff6b4a]" />
                <p className="text-[14px] leading-relaxed text-white/70">{warning}</p>
              </GlassCard>
            ))}
          </div>
        </>
      )}
    </Block>
  );
}

const DIMENSIONER = {
  sektorer: 'Sektor',
  lander: 'Land',
  bolag: 'Bolag',
  kind: 'Tillgångsslag',
  bank: 'Bank',
  konto: 'Konto',
  currency: 'Valuta',
  tags: 'Teman',
} as const;

const KALLA = { fi: 'Finansinspektionen', danske: 'Danske Invest' } as const;

function Exposure({
  holdings,
  fondsvar: { svar, fel, igen },
}: {
  holdings: Holding[];
  fondsvar: ReturnType<typeof useFondinnehav>;
}) {
  const { state, valutor } = useStore();
  const { banker, konton } = state;
  const fx = valutor.kurser;
  const [dimension, setDimension] = useState<keyof typeof DIMENSIONER>('sektorer');
  const genom = useMemo(
    () => (svar ? genomlysPortfolj(valuate(holdings, fx), svar) : null),
    [holdings, svar, fx],
  );
  // Cash har ingen sektor, inget land och inget tema.
  const cash = konton.filter((k) => (k.cash ?? 0) > 0);
  const cashrader = cash.map((k) => ({
    value: k.cash!,
    label:
      dimension === 'bank'
        ? bankFor({ kontoId: k.id, account: k.typ }, banker, konton)!.namn
        : dimension === 'konto'
          ? kontonamn(k.id, banker, konton)!
          : dimension === 'currency'
            ? 'SEK'
            : 'cash',
  }));
  const genomlyst = dimension === 'sektorer' || dimension === 'lander' || dimension === 'bolag';
  const data = genomlyst
    ? (genom?.[dimension] ?? [])
    : exposureBy(
        holdings,
        dimension === 'bank'
          ? (h) => bankFor(h, banker, konton)?.namn ?? 'Ingen bank vald'
          : dimension === 'konto'
            ? (h) => kontotext(h, banker, konton)
            : dimension,
        fx,
        dimension === 'tags' ? [] : cashrader,
      );
  const visade = dimension === 'bolag' ? data.slice(0, 20) : data;

  return (
    <Block className="!mt-0 space-y-0">
      <SectionTitle>Dela upp på</SectionTitle>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(DIMENSIONER) as (keyof typeof DIMENSIONER)[]).map((d) => (
          <button key={d} onClick={() => setDimension(d)} aria-pressed={dimension === d}>
            <Chip color={dimension === d ? 'var(--accent)' : 'rgba(255,255,255,0.45)'}>
              {DIMENSIONER[d]}
            </Chip>
          </button>
        ))}
      </div>

      <SectionTitle>{DIMENSIONER[dimension]}</SectionTitle>
      <GlassCard>
        {genomlyst && fel ? (
          <div className="space-y-3">
            <p className="text-[14px] leading-relaxed text-white/75">{fel}</p>
            <Button rounded outline onClick={igen}>
              Försök igen
            </Button>
          </div>
        ) : genomlyst && !genom ? (
          <p className="text-[14px] text-[var(--ink-3)]">Läser vad fonderna äger… Första gången kan det ta en stund.</p>
        ) : (
          <BarList
            data={visade.map((e) => ({
              label: e.label,
              value: e.value,
              formatted: kr(e.value),
              meta: `${(e.share * 100).toFixed(1).replace('.', ',')} %`,
            }))}
          />
        )}
      </GlassCard>

      {genomlyst && genom && (
        <div className="space-y-2 px-1 pt-3 text-[12px] leading-relaxed text-[var(--ink-3)]">
          {dimension === 'bolag' && (
            <p>
              De {visade.length} största, över alla fonder och egna aktier. Siffrorna är en undre
              gräns: Danske Invest visar bara de tio största innehaven per fond.
            </p>
          )}
          {genom.luckor.map((l) => (
            <p key={l.namn} className="text-[var(--ink-2)]">
              {l.namn} räknas som okänt: {l.skal}.
            </p>
          ))}
          {genom.kallor.map((k) => (
            <p key={k.namn}>
              {k.namn}: {KALLA[k.kalla]}, innehav per {k.datum}
            </p>
          ))}
        </div>
      )}
      {cash.length > 0 && (genomlyst || dimension === 'tags') && (
        <p className="px-1 pt-3 text-[12px] leading-relaxed text-[var(--ink-3)]">
          Gäller innehaven. Din cash ingår inte här.
        </p>
      )}
      {dimension === 'currency' && (
        <p className="px-1 pt-3 text-[12px] leading-relaxed text-[var(--ink-3)]">
          Valutan innehavet handlas i. En fond i kronor kan ändå äga dollartillgångar, se Land.
        </p>
      )}
      {dimension === 'tags' && (
        <p className="px-1 pt-3 text-[12px] leading-relaxed text-[var(--ink-3)]">
          Ett innehav räknas fullt i varje tema det bär. Summan kan därför överstiga 100 % — det är
          meningen, teman överlappar.
        </p>
      )}
    </Block>
  );
}
