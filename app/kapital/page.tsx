'use client';

import { Block, Button } from 'konsta/react';
import { useEffect, useMemo, useState } from 'react';
import { BarList } from '@/components/charts';
import HoldingForm from '@/components/HoldingForm';
import { IconPlus, IconSparkle, IconWarning } from '@/components/icons';
import Shell from '@/components/Shell';
import { RaderaKnapp } from '@/components/sparning';
import { Chip, EmptyState, GlassCard, Row, SectionTitle, StatTile, Tabs } from '@/components/ui';
import { concentrationWarnings, exposureBy, summarize, valuate } from '@/lib/analytics';
import { arFond, genomlysPortfolj, type Innehavssvar } from '@/lib/exponering';
import { useFondkurser } from '@/lib/fondkurser';
import { useStore } from '@/lib/store';
import { talTillText } from '@/lib/tal';
import type { Holding } from '@/lib/types';
import { kr, pct } from '@/lib/utils';

type View = 'portfolj' | 'exponering' | 'bevakning' | 'briefing';

export default function KapitalPage() {
  const { state, ready, saveHolding, removeHolding } = useStore();
  const kursfel = useFondkurser();
  const [view, setView] = useState<View>('portfolj');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Holding | undefined>();
  // Byts efter varje sparat innehav, så nästa formulär börjar tomt.
  const [omgang, setOmgang] = useState(0);

  const holdings = state.holdings;
  const summary = useMemo(() => summarize(holdings, state.cashflows), [holdings, state.cashflows]);
  const valuations = useMemo(
    () => valuate(holdings).sort((a, b) => b.marketValue - a.marketValue),
    [holdings],
  );
  const warnings = useMemo(() => concentrationWarnings(holdings), [holdings]);

  async function handleSave(holding: Holding) {
    if (!(await saveHolding(holding))) return false;
    setFormOpen(false);
    setEditing(undefined);
    setOmgang((n) => n + 1);
    return true;
  }

  return (
    <Shell
      title="Kapital"
      subtitle={ready ? `${holdings.length} innehav · ${kr(summary.marketValue)}` : 'Läser…'}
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
            ['exponering', 'Exponering'],
            ['briefing', 'Omvärlden'],
            ] as const
          }
        />
      </Block>

      {holdings.length === 0 ? (
        <Block className="!mt-6">
          <EmptyState
            title="Tom portfölj"
            body="Lägg in aktier, fonder och ETF:er med antal och GAV. Kurs är valfri — utan den värderas innehavet till anskaffningsvärde, och appen säger det rakt ut i stället för att visa en påhittad siffra."
            action={
              <Button rounded onClick={() => setFormOpen(true)} className="mt-2">
                Lägg till första innehavet
              </Button>
            }
          />
        </Block>
      ) : view === 'portfolj' ? (
        <Portfolio
          summary={summary}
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
        <Exposure holdings={holdings} />
      ) : view === 'bevakning' ? (
        <Bevakning holdings={holdings} />
      ) : (
        <Briefing holdings={holdings} totalValue={summary.marketValue} />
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
      />
    </Shell>
  );
}

/* ------------------------------------------------------------------ */

function Portfolio({
  summary,
  valuations,
  warnings,
  kursfel,
  onEdit,
  onRemove,
}: {
  summary: ReturnType<typeof summarize>;
  valuations: ReturnType<typeof valuate>;
  warnings: string[];
  kursfel: string | null;
  onEdit: (h: Holding) => void;
  onRemove: (id: string) => Promise<boolean>;
}) {
  const okopplade = valuations.map((v) => v.holding).filter((h) => arFond(h) && !h.isin);

  return (
    <Block className="!mt-0 space-y-0">
      <SectionTitle>Ställning</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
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
      </div>

      {summary.unpricedCount > 0 && (
        <GlassCard className="mt-3 flex items-start gap-3">
          <IconWarning className="w-5 h-5 shrink-0 text-[#ff6b4a]" />
          <p className="text-[14px] leading-relaxed text-white/70">
            {summary.unpricedCount} innehav saknar kurs och räknas till anskaffningsvärde. Det gör
            att {(summary.staleShare * 100).toFixed(0)} % av portföljvärdet ovan är en placeholder,
            inte en marknadsvärdering.
          </p>
        </GlassCard>
      )}

      {kursfel && <p className="px-1 pt-3 text-[12px] text-[var(--ink-2)]">{kursfel}</p>}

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
                    v.holding.account,
                    v.hasPrice
                      ? v.holding.lastPriceAt && `kurs ${new Date(v.holding.lastPriceAt).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' })}`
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

      <SectionTitle>Kassaflöden</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        <StatTile label="Insatt" value={kr(summary.deposited)} />
        <StatTile label="Uttaget" value={kr(summary.withdrawn)} />
        <StatTile label="Utdelningar" value={kr(summary.dividends)} tone="up" />
        <StatTile label="Avgifter" value={kr(summary.fees)} tone="down" />
      </div>
    </Block>
  );
}

const DIMENSIONER = {
  sektorer: 'Sektor',
  lander: 'Land',
  bolag: 'Bolag',
  kind: 'Tillgångsslag',
  account: 'Konto',
  currency: 'Valuta',
  tags: 'Teman',
} as const;

const KALLA = { fi: 'Finansinspektionen', danske: 'Danske Invest' } as const;

function Exposure({ holdings }: { holdings: Holding[] }) {
  const [dimension, setDimension] = useState<keyof typeof DIMENSIONER>('sektorer');
  const [svar, setSvar] = useState<Innehavssvar | null>(null);
  const [fel, setFel] = useState<string | null>(null);
  const [forsok, setForsok] = useState(0);

  const lista = (fond: boolean) =>
    holdings.flatMap((h) => (h.isin && arFond(h) === fond ? [h.isin] : [])).sort();
  const fraga = JSON.stringify({ fonder: lista(true), aktier: lista(false) });

  useEffect(() => {
    let aktuell = true;
    setSvar(null);
    setFel(null);
    void (async () => {
      try {
        const res = await fetch('/api/fonder/innehav', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: fraga,
        });
        const payload = await res.json();
        if (!res.ok) throw new Error(payload.message);
        if (aktuell) setSvar(payload);
      } catch {
        if (aktuell) setFel('Det gick inte att hämta vad fonderna äger. Försök igen om en stund.');
      }
    })();
    return () => {
      aktuell = false;
    };
  }, [fraga, forsok]);

  const genom = useMemo(
    () => (svar ? genomlysPortfolj(valuate(holdings), svar) : null),
    [holdings, svar],
  );
  const genomlyst = dimension === 'sektorer' || dimension === 'lander' || dimension === 'bolag';
  const data = genomlyst ? (genom?.[dimension] ?? []) : exposureBy(holdings, dimension);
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
            <Button rounded outline onClick={() => setForsok((n) => n + 1)}>
              Försök igen
            </Button>
          </div>
        ) : genomlyst && !genom ? (
          <p className="text-[14px] text-[var(--ink-3)]">Läser vad fonderna äger…</p>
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

function Briefing({ holdings, totalValue }: { holdings: Holding[]; totalValue: number }) {
  const [state, setState] = useState<
    | { status: 'idle' }
    | { status: 'loading' }
    | { status: 'error'; message: string }
    | { status: 'done'; brief: string; sources: { title: string; url: string }[]; at: string }
  >({ status: 'idle' });

  async function run() {
    setState({ status: 'loading' });
    const total = totalValue || 1;
    const vals = valuate(holdings);
    try {
      const response = await fetch('/api/kapital/brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          holdings: vals.map((v) => ({
            name: v.holding.name,
            ticker: v.holding.ticker,
            kind: v.holding.kind,
            share: v.marketValue / total,
            currency: v.holding.currency,
            tags: v.holding.tags,
          })),
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setState({ status: 'error', message: payload.message ?? 'Något gick fel.' });
        return;
      }
      setState({
        status: 'done',
        brief: payload.brief,
        sources: payload.sources ?? [],
        at: payload.generatedAt,
      });
    } catch (e) {
      setState({ status: 'error', message: e instanceof Error ? e.message : 'Nätverksfel.' });
    }
  }

  return (
    <Block className="!mt-0 space-y-0">
      <SectionTitle>Omvärldsbild</SectionTitle>
      <GlassCard className="space-y-3">
        <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">
          Modellen söker upp vad som händer just nu och ställer det mot dina innehav — vad som talar
          emot, vad som talar för, och vad som är värt att hålla ögonen på. Det är en lägesbild, inte
          rådgivning.
        </p>
        <Button
          rounded
          onClick={run}
          disabled={state.status === 'loading' || holdings.length === 0}
        >
          <span className="flex items-center gap-2">
            <IconSparkle
              className={`w-5 h-5 ${state.status === 'loading' ? 'animate-pulse' : ''}`}
            />
            {state.status === 'loading' ? 'Söker och analyserar…' : 'Hämta lägesbild'}
          </span>
        </Button>
        {state.status === 'loading' && (
          <p className="text-[13px] text-[var(--ink-3)]">
            Det här tar en halv minut. Modellen gör riktiga webbsökningar.
          </p>
        )}
      </GlassCard>

      {state.status === 'error' && (
        <GlassCard className="mt-3 flex items-start gap-3">
          <IconWarning className="w-5 h-5 shrink-0 text-[#ff6b4a]" />
          <p className="text-[14px] leading-relaxed text-white/75">{state.message}</p>
        </GlassCard>
      )}

      {state.status === 'done' && (
        <>
          <SectionTitle>
            Lägesbild {new Date(state.at).toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' })}
          </SectionTitle>
          <GlassCard>
            <Markdown text={state.brief} />
          </GlassCard>

          {state.sources.length > 0 && (
            <>
              <SectionTitle>Källor</SectionTitle>
              <GlassCard className="!p-0 overflow-hidden">
                <ul className="divide-y divide-[var(--hair)]">
                  {state.sources.map((source, i) => (
                    <li key={i}>
                      <a
                        href={source.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block px-4 py-3 active:bg-white/[0.06]"
                      >
                        <span className="block truncate text-[14px] text-white">
                          {source.title}
                        </span>
                        <span className="block truncate text-[12px] text-[var(--ink-3)]">
                          {safeHost(source.url)}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </GlassCard>
            </>
          )}
        </>
      )}
    </Block>
  );
}

function safeHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/**
 * Minimal markdown: rubriker, punktlistor, fet text, brödtext.
 * Räcker för briefingens fasta struktur och undviker ett helt beroende.
 * Texten renderas aldrig som HTML — allt går genom React som ren text.
 */
function Markdown({ text }: { text: string }) {
  const lines = text.split('\n');

  return (
    <div className="space-y-2">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return null;

        if (trimmed.startsWith('## ')) {
          return (
            <h3
              key={i}
              className="pt-3 text-[13px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-3)] first:pt-0"
            >
              {trimmed.slice(3)}
            </h3>
          );
        }
        if (trimmed.startsWith('# ')) {
          return (
            <h2 key={i} className="text-[18px] font-semibold text-white">
              {trimmed.slice(2)}
            </h2>
          );
        }
        if (/^[-*]\s/.test(trimmed)) {
          return (
            <p key={i} className="flex gap-2 text-[14px] leading-relaxed text-white/75">
              <span className="text-[var(--ink-3)]">·</span>
              <span>{bold(trimmed.replace(/^[-*]\s/, ''))}</span>
            </p>
          );
        }
        return (
          <p key={i} className="text-[14px] leading-relaxed text-white/75">
            {bold(trimmed)}
          </p>
        );
      })}
    </div>
  );
}

function bold(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={i} className="font-semibold text-white">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

/* ------------------------------------------------------------------ */
/* Bolagsbevakning via BörsAPI                                         */
/* ------------------------------------------------------------------ */

interface BevakningRad {
  bolagId: string;
  nastaRapport: { datum: string; typ: string; period: string | null; bekraftat: boolean } | null;
  insyn: { koper: number; saljer: number; nettoSek: number; vdNettoSek: number } | null;
  blankning: { andel: number; antalPositioner: number; senast: string | null } | null;
  fel: string | null;
}

const RAPPORTTYP: Record<string, string> = {
  INTERIM: 'Delårsrapport',
  YEAR_END: 'Bokslutskommuniké',
  ANNUAL_REPORT: 'Årsredovisning',
  DIVIDEND: 'Utdelning',
  AGM: 'Årsstämma',
};

function Bevakning({ holdings }: { holdings: Holding[] }) {
  const kopplade = useMemo(() => holdings.filter((h) => h.borsapiId), [holdings]);
  const [rader, setRader] = useState<BevakningRad[] | null>(null);
  const [laddar, setLaddar] = useState(false);
  const [fel, setFel] = useState<string | null>(null);
  const [kvot, setKvot] = useState<{ used: number; limit: number; remaining: number } | null>(null);

  async function hamta() {
    setLaddar(true);
    setFel(null);
    try {
      const res = await fetch('/api/borsdata/bevakning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bolagIds: kopplade.map((h) => h.borsapiId) }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFel(payload.message ?? 'Kunde inte hämta bolagsdata.');
        return;
      }
      setRader(payload.bevakningar as BevakningRad[]);
      setKvot(payload.kvot ?? null);
    } catch (e) {
      setFel(e instanceof Error ? e.message : 'Nätverksfel.');
    } finally {
      setLaddar(false);
    }
  }

  const perBolag = useMemo(
    () => new Map((rader ?? []).map((r) => [r.bolagId, r])),
    [rader],
  );

  if (kopplade.length === 0) {
    return (
      <Block className="!mt-6">
        <EmptyState
          title="Inga innehav är kopplade till ett bolag"
          body="Öppna ett innehav och slå upp bolaget i sökrutan högst upp. Då kan appen hämta rapportkalender, insynshandel och blankning för exakt rätt bolag. Fonder och utländska aktier finns inte hos BörsAPI."
        />
      </Block>
    );
  }

  return (
    <Block className="!mt-0 space-y-0">
      <SectionTitle>Vad händer i bolagen</SectionTitle>
      <GlassCard className="space-y-3">
        <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">
          BörsAPI ger rapportkalender, insynshandel och blankning för {kopplade.length} kopplade
          innehav. Den ger <strong className="font-semibold text-white/75">inga kurser</strong> —
          kursen matar du in själv eller hämtar från Finnhub.
        </p>
        <Button rounded onClick={() => void hamta()} disabled={laddar}>
          <span className="flex items-center gap-2">
            <IconSparkle className={`w-5 h-5 ${laddar ? 'animate-pulse' : ''}`} />
            {laddar ? 'Hämtar…' : 'Hämta bolagsdata'}
          </span>
        </Button>
        {kvot && (
          <p className="text-[12px] text-[var(--ink-3)]">
            API-kvot: {kvot.used} av {kvot.limit} använda, {kvot.remaining} kvar. Kalender,
            insyn och blankning drar ingen kvot — bara bolagssökningen gör det.
          </p>
        )}
      </GlassCard>

      {fel && (
        <GlassCard className="mt-3 flex items-start gap-3">
          <IconWarning className="w-5 h-5 shrink-0 text-[#ff6b4a]" />
          <p className="text-[14px] leading-relaxed text-white/75">{fel}</p>
        </GlassCard>
      )}

      {rader && (
        <>
          <SectionTitle>Innehav</SectionTitle>
          <div className="space-y-3">
            {kopplade.map((h) => {
              const rad = perBolag.get(h.borsapiId!);
              const netto = rad?.insyn?.nettoSek ?? 0;
              return (
                <GlassCard key={h.id} className="space-y-3">
                  <div>
                    <h3 className="text-[16px] font-semibold text-white">{h.name}</h3>
                    <p className="text-[12px] text-[var(--ink-3)]">
                      {[h.ticker, h.borsapiNamn !== h.name ? h.borsapiNamn : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>

                  {rad?.fel && (
                    <p className="text-[12px] text-[#ff6b4a]">{rad.fel}</p>
                  )}

                  <div className="grid grid-cols-1 gap-2">
                    <Row
                      label="Nästa rapport"
                      sub={
                        rad?.nastaRapport
                          ? [
                              RAPPORTTYP[rad.nastaRapport.typ] ?? rad.nastaRapport.typ,
                              rad.nastaRapport.period,
                              rad.nastaRapport.bekraftat ? 'bekräftat' : 'preliminärt',
                            ]
                              .filter(Boolean)
                              .join(' · ')
                          : 'Inget datum publicerat'
                      }
                      value={rad?.nastaRapport?.datum ?? '–'}
                    />
                    <Row
                      label="Insynshandel, 90 dagar"
                      sub={
                        rad?.insyn
                          ? `${rad.insyn.koper} köp · ${rad.insyn.saljer} sälj${
                              rad.insyn.vdNettoSek
                                ? ` · VD netto ${kr(rad.insyn.vdNettoSek)}`
                                : ''
                            }`
                          : 'Ingen insynshandel registrerad'
                      }
                      value={
                        rad?.insyn ? (
                          <span
                            className={
                              netto > 0
                                ? 'text-[var(--accent)]'
                                : netto < 0
                                  ? 'text-[#ff6b4a]'
                                  : 'text-white/70'
                            }
                          >
                            {netto > 0 ? '+' : ''}
                            {kr(netto)}
                          </span>
                        ) : (
                          '–'
                        )
                      }
                    />
                    <Row
                      label="Blankat"
                      sub={
                        rad?.blankning && rad.blankning.antalPositioner > 0
                          ? `${rad.blankning.antalPositioner} aktiva positioner${
                              rad.blankning.senast ? ` · senast ${rad.blankning.senast}` : ''
                            }`
                          : 'Inga anmälda positioner över 0,5 %'
                      }
                      value={
                        rad?.blankning && rad.blankning.andel > 0
                          ? `${rad.blankning.andel.toFixed(2).replace('.', ',')} %`
                          : '–'
                      }
                    />
                  </div>
                </GlassCard>
              );
            })}
          </div>

          <p className="px-1 pt-3 text-[12px] leading-relaxed text-[var(--ink-3)]">
            Insynshandel mäts över 90 dagar. Trettio dagar blir brus av en enskild transaktion,
            trehundrasextiofem jämnar ut allt som faktiskt säger något. Blankningsandelen räknar
            bara positioner över 0,5 %, eftersom det är där anmälningsplikten går.
          </p>
        </>
      )}
    </Block>
  );
}
