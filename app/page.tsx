'use client';

import { Block } from 'konsta/react';
import Link from 'next/link';
import { useMemo } from 'react';
import { ColumnChart, Reactor, StackedShare, TIER_COLORS } from '@/components/charts';
import { IconArrowRight, IconJarvis, IconSamtal } from '@/components/icons';
import { useJarvis } from '@/components/jarvis/Jarvis';
import Shell from '@/components/Shell';
import { Snabbtanke } from '@/components/Tankar';
import { GlassCard, Grid, RuleHeading, Siffra, StatTile } from '@/components/ui';
import {
  businessByMonth,
  buildInsights,
  flattenItems,
  isOpen,
  spendByTier,
  summarize,
  summarizeBusiness,
  weeklyLoad,
  workoutVolume,
} from '@/lib/analytics';
import { kostnaderPerManad } from '@/lib/fastakostnader';
import { cashPaKonton } from '@/lib/konton';
import { avkastning, glomdInsattning } from '@/lib/sparande';
import { lagesrapport } from '@/lib/lagesrapport';
import { useKurser } from '@/lib/kurser';
import { useStore } from '@/lib/store';
import { daysAgo, kr, monthLabel, monthLongLabel, num, pct, today } from '@/lib/utils';

/**
 * Huvudskärmen.
 *
 * Rutnätet har ALLTID samma form. En ruta utan underlag visar ett streck och
 * säger rakt ut vad som saknas, i stället för att försvinna eller fyllas med
 * en rimlig siffra. Det är samma regel som gäller i resten av appen, och det
 * är också vad som gör att skärmen ser avsiktlig ut den dagen allt är tomt:
 * en instrumentpanel med nollställda instrument är fortfarande en
 * instrumentpanel. En med hälften av instrumenten borttagna är trasig.
 */
export default function HomePage() {
  const { state, ready, activeCompany, valutor } = useStore();
  useKurser();
  const oppnaJarvis = useJarvis();
  const manad = today().slice(0, 7);

  /* --- Företag: det aktiva bolaget ---------------------------------- */
  const bolagId = activeCompany?.id;
  const deals = useMemo(
    () => state.deals.filter((d) => d.companyId === bolagId),
    [state.deals, bolagId],
  );
  const fixedCosts = useMemo(
    () => kostnaderPerManad(state.fixedCosts.filter((c) => c.companyId === bolagId), manad),
    [state.fixedCosts, bolagId, manad],
  );
  const foretag = useMemo(
    () => summarizeBusiness(deals, fixedCosts, manad),
    [deals, fixedCosts, manad],
  );
  const foretagTotalt = useMemo(() => summarizeBusiness(deals, fixedCosts), [deals, fixedCosts]);
  const manader = useMemo(() => businessByMonth(deals, fixedCosts), [deals, fixedCosts]);
  const harForetag = deals.length > 0 || fixedCosts.length > 0;

  /* --- Kapital ------------------------------------------------------ */
  const cash = useMemo(() => cashPaKonton(state.konton), [state.konton]);
  const portfolj = useMemo(
    () => summarize(state.holdings, state.cashflows, valutor.kurser),
    [state.holdings, state.cashflows, valutor],
  );

  const egna = useMemo(
    () => avkastning(portfolj, cash, state.cashflows, today()),
    [portfolj, cash, state.cashflows],
  );

  /* --- Mat ---------------------------------------------------------- */
  const senasteKvitton = useMemo(
    () => state.receipts.filter((r) => r.purchasedAt >= daysAgo(30)),
    [state.receipts],
  );
  const matUtgift = senasteKvitton.reduce((a, r) => a + r.total, 0);
  const tiers = useMemo(() => spendByTier(flattenItems(senasteKvitton)), [senasteKvitton]);
  const matInsikt = useMemo(() => buildInsights(state.receipts)[0], [state.receipts]);

  /* --- Kraft -------------------------------------------------------- */
  const senastePass = useMemo(
    () => state.workouts.filter((w) => w.date >= daysAgo(28)),
    [state.workouts],
  );
  const volym = senastePass.reduce((a, w) => a + workoutVolume(w), 0);
  const veckor = useMemo(() => weeklyLoad(state.workouts), [state.workouts]);
  const trend =
    veckor.length >= 2 ? veckor[veckor.length - 1].volume - veckor[veckor.length - 2].volume : 0;

  const moduler = [
    { namn: 'Företag', rader: state.deals.length, href: '/foretag', enhet: 'affärer' },
    { namn: 'Kapital', rader: state.holdings.length, href: '/kapital', enhet: 'innehav' },
    { namn: 'Kvitton', rader: state.receipts.length, href: '/kvitton', enhet: 'kvitton' },
    { namn: 'Kraft', rader: state.workouts.length, href: '/kraft', enhet: 'pass' },
  ];
  const senaste = state.workouts.reduce((a, w) => (w.date > a ? w.date : a), '');
  const glomdManad = glomdInsattning(state.cashflows, today());
  const punkter = lagesrapport({
    harForetag,
    manaden: foretag,
    // Hubbens affärer går inte att ändra här, så dem finns inget att göra åt.
    totalt: {
      ejFakturerat: foretagTotalt.ejFakturerat,
      pipelineUtanSannolikhetAntal: deals.filter(
        (d) => d.ursprung !== 'crm' && isOpen(d) && d.sannolikhet === undefined,
      ).length,
    },
    innehav: state.holdings.length,
    utanKurs: portfolj.unpricedCount,
    glomd: glomdManad ? monthLongLabel(glomdManad).toLowerCase() : null,
    dagarSedanPass: senaste ? Math.round((Date.parse(today()) - Date.parse(senaste)) / 86_400_000) : null,
    kr,
  });
  const oppnaTankar = state.tankar.filter((t) => t.lage !== 'klar').length;
  const tomt = ready && moduler.every((m) => m.rader === 0);

  return (
    <Shell title="Jarvis" egenKarna subtitle={`${halsning()}${activeCompany ? ` ${activeCompany.namn} i fokus.` : ''}`} right={<KontoLank />}>
      <Block className="!mt-0 !mb-0 !px-4 lg:!px-0">
        {/* ── Kärnan: månadens resultat ───────────────────────────── */}

        <Grid>
          <section className="col-span-2 flex flex-col gap-4 sm:col-span-4 lg:col-span-5">
            <Reactor tb={foretag.tb} fasta={foretag.fastaKostnader} format={(n) => kr(n)}>
              <span className="micro !text-[10px]">Resultat</span>
              <span
                className="tnum mt-1 text-[34px] leading-none font-light tracking-tight text-white"
                style={{
                  color: harForetag && foretag.resultat < 0 ? '#ff6b4a' : undefined,
                  textShadow: '0 0 28px rgb(var(--accent-rgb) / 0.75), 0 1px 10px rgb(0 0 0 / 0.9)',
                }}
              >
                <Siffra>{harForetag ? kr(foretag.resultat) : '–'}</Siffra>
              </span>
              <span className="mt-2 text-[12px] text-[var(--ink-2)]">
                {harForetag ? monthLongLabel(manad) : 'Inga affärer inlagda'}
              </span>
            </Reactor>

            {foretag.fastaKostnader > 0 && (
              <p className="-mt-2 px-4 text-center text-[13px] leading-relaxed text-[var(--ink-2)]">
                Täckningsbidrag {kr(foretag.tb)} minus {kr(foretag.fastaKostnader)} i fasta
                kostnader. {Math.round((Math.max(foretag.tb, 0) / foretag.fastaKostnader) * 100)} %
                av nollpunkten.
              </p>
            )}

            {harForetag && (
              <div className="grid grid-cols-3 gap-3 text-center">
                <Mini label="Omsatt" value={kr(foretag.omsattning)} />
                <Mini
                  label="TG"
                  value={foretag.tg !== undefined ? `${foretag.tg.toFixed(0)} %` : '–'}
                />
                <Mini label="Vunna" value={String(foretag.antalVunna)} />
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => oppnaJarvis()}
                className="field tryck relative flex min-h-12 min-w-0 flex-1 items-center gap-3 !rounded-full px-4 text-left text-[15px] text-[var(--ink-2)]"
              >
                <IconJarvis className="h-6 w-6 shrink-0 text-[var(--accent)]" />
                Vad vill du veta?
              </button>
              <Link
                href="/samtal"
                prefetch
                aria-label="Alla samtal"
                className="field tryck relative flex h-12 !w-12 shrink-0 items-center justify-center !rounded-full text-[var(--accent)]"
              >
                <IconSamtal className="h-6 w-6" />
              </Link>
            </div>

            {ready && !tomt && (
              <GlassCard accent className="rapport">
                <span className="micro">Lägesrapport</span>
                {punkter.length > 0 ? (
                  <ul className="mt-1.5">
                    {punkter.map((p) => (
                      <li key={p.text}>
                        <Link
                          href={p.href}
                          className="flex min-h-11 items-center gap-3 py-2 text-[15px] leading-snug text-white"
                        >
                          <span aria-hidden className="puls" />
                          <span className="flex-1">{p.text}</span>
                          <IconArrowRight className="h-4 w-4 shrink-0 text-[var(--ink-3)]" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-[15px] text-white">Inget kräver dig just nu.</p>
                )}
              </GlassCard>
            )}

            <GlassCard>
              <div className="flex items-center justify-between gap-3">
                <span className="micro">Tankeboard</span>
                <Link href="/tankar" prefetch className="-my-2 py-2 text-[13px] font-medium text-[var(--accent)]">
                  {oppnaTankar > 0 ? `Visa ${oppnaTankar}` : 'Öppna'}
                </Link>
              </div>
              <Snabbtanke />
            </GlassCard>
          </section>

          <GlassCard accent className="col-span-2 flex flex-col gap-4 sm:col-span-4 lg:col-span-7">
            <span className="micro">Säljläget</span>
            <div className="grid grid-cols-2 content-start gap-x-4 gap-y-5 sm:gap-x-6">
              <Kpi
                label="Pipeline"
                value={deals.length > 0 ? kr(foretagTotalt.pipeline) : '–'}
                sub={
                  deals.length > 0
                    ? `Viktat ${kr(foretagTotalt.viktadPipeline)}`
                    : 'Inga öppna affärer'
                }
              />
              <Kpi
                label="Vinstfrekvens"
                value={
                  foretagTotalt.vinstfrekvens !== undefined
                    ? `${foretagTotalt.vinstfrekvens.toFixed(0)} %`
                    : '–'
                }
                sub={
                  foretagTotalt.vinstfrekvens !== undefined
                    ? `${foretagTotalt.antalVunna} vunna · ${foretagTotalt.antalForlorade} förlorade`
                    : 'Inga avgjorda affärer'
                }
              />
              <Kpi
                label="Snittaffär"
                value={foretagTotalt.snittaffar !== undefined ? kr(foretagTotalt.snittaffar) : '–'}
                sub={
                  foretagTotalt.snittaffar !== undefined
                    ? `Över ${foretagTotalt.antalVunna} vunna`
                    : 'Kräver en vunnen affär'
                }
              />
              <Kpi
                label="Säljcykel"
                value={
                  foretagTotalt.saljcykelDagar !== undefined
                    ? `${num(foretagTotalt.saljcykelDagar)} d`
                    : '–'
                }
                sub={
                  foretagTotalt.saljcykelDagar !== undefined
                    ? 'Median, öppnad till stängd'
                    : 'Kräver en vunnen affär'
                }
              />
            </div>
            {foretagTotalt.pipelineUtanSannolikhet > 0 && (
              <p className="hair-t pt-3 text-[11px] leading-relaxed text-[var(--ink-3)]">
                {kr(foretagTotalt.pipelineUtanSannolikhet)} av pipelinen saknar satt sannolikhet och
                ingår inte i den viktade siffran
                {foretagTotalt.pipelineUtanSannolikhetAntal > 0 &&
                  ` (${foretagTotalt.pipelineUtanSannolikhetAntal} st)`}
                .
              </p>
            )}

            {manader.length >= 2 && (
              <div className="hair-t pt-4">
                <span className="micro">Resultat per månad</span>
                <div className="mt-3">
                  <ColumnChart
                    data={manader.map((m) => ({ label: monthLabel(m.manad), value: m.resultat }))}
                    format={(n) => kr(n)}
                    height={104}
                  />
                </div>
              </div>
            )}
          </GlassCard>
        </Grid>

        {/* ── Kapital + Kraft ─────────────────────────────────────── */}
        <div data-tron="gron">
          <RuleHeading action={<Pil href="/kapital" />}>Kapital</RuleHeading>
          <Grid>
            <StatTile
              label={cash.kanda > 0 ? 'Innehav och cash' : 'Marknadsvärde'}
              value={state.holdings.length > 0 || cash.kanda > 0 ? kr(portfolj.marketValue + cash.summa) : '–'}
              hint={
                cash.kanda > 0
                  ? `${state.holdings.length} innehav · cash ${kr(cash.summa)}`
                  : state.holdings.length > 0
                  ? `${state.holdings.length} innehav · anskaffat ${kr(portfolj.costBasis)}`
                  : 'Inga innehav inlagda'
              }
              emphasis="stor"
              className="col-span-2 sm:col-span-2 lg:col-span-4"
            />
            <StatTile
              label="Orealiserat"
              value={state.holdings.length > 0 ? kr(portfolj.gain) : '–'}
              delta={state.holdings.length > 0 ? pct(portfolj.gainPct) : undefined}
              tone={portfolj.gain >= 0 ? 'up' : 'down'}
              hint={
                portfolj.unpricedCount > 0
                  ? `${portfolj.unpricedCount} innehav saknar kurs och räknas till anskaffningsvärde`
                  : undefined
              }
              emphasis="stor"
              className="col-span-2 sm:col-span-2 lg:col-span-4"
            />
            <StatTile
              label={egna.stammer ? 'Vinst på insatta pengar' : 'Insatt'}
              value={egna.stammer ? kr(egna.vinst) : portfolj.deposited > 0 ? kr(egna.insatt) : '–'}
              delta={egna.stammer && egna.procent !== undefined ? pct(egna.procent) : undefined}
              tone={egna.stammer ? (egna.vinst >= 0 ? 'up' : 'down') : undefined}
              hint={
                egna.stammer
                  ? `${kr(egna.insatt)} insatt`
                  : portfolj.deposited > 0
                    ? 'Alla insättningar är inte inlagda'
                    : 'Inga insättningar inlagda'
              }
              emphasis="stor"
              className="col-span-2 sm:col-span-4 lg:col-span-4"
            />
          </Grid>
        </div>

        <div data-tron="rod">
          <RuleHeading action={<Pil href="/kraft" />}>Kraft · fyra veckor</RuleHeading>
          <Grid>
            <StatTile
              label="Volym"
              value={senastePass.length > 0 ? `${num(volym / 1000, 1)} ton` : '–'}
              delta={
                trend !== 0 ? `${trend > 0 ? '+' : ''}${num(trend)} kg mot förra veckan` : undefined
              }
              tone={trend > 0 ? 'up' : trend < 0 ? 'down' : 'neutral'}
              hint={senastePass.length === 0 ? 'Inga pass loggade' : undefined}
              emphasis="stor"
              className="col-span-1 sm:col-span-2 lg:col-span-4"
            />
            <StatTile
              label="Pass"
              value={senastePass.length > 0 ? String(senastePass.length) : '–'}
              hint={
                senastePass.length > 0
                  ? `${(senastePass.length / 4).toFixed(1)} per vecka`
                  : 'Logga ett pass för att starta kurvan'
              }
              emphasis="stor"
              className="col-span-1 sm:col-span-2 lg:col-span-4"
            />
            <GlassCard className="col-span-2 sm:col-span-4 lg:col-span-4">
              <span className="micro">Veckobelastning</span>
              <div className="mt-3">
                <ColumnChart
                  data={veckor.slice(-8).map((v) => ({ label: v.week, value: v.volume }))}
                  format={(n) => `${num(n)} kg`}
                  height={76}
                />
              </div>
            </GlassCard>
          </Grid>
        </div>

        {/* ── Mat ─────────────────────────────────────────────────── */}
        <div data-tron="lila">
          <RuleHeading action={<Pil href="/kvitton" />}>Mat · 30 dagar</RuleHeading>
          <Grid>
            <StatTile
              label="Utgift"
              value={senasteKvitton.length > 0 ? kr(matUtgift) : '–'}
              hint={
                senasteKvitton.length > 0
                  ? `${senasteKvitton.length} kvitton`
                  : 'Inga kvitton de senaste 30 dagarna'
              }
              emphasis="stor"
              className="col-span-2 sm:col-span-2 lg:col-span-4"
            />
            <GlassCard className="col-span-2 sm:col-span-2 lg:col-span-8">
              <span className="micro">Vart matpengarna går</span>
              <div className="mt-3">
                {/* Divergerande skala: appens två poler med neutral mitt.
                  Segmenten är direktmärkta — färgen bär aldrig ensam. */}
                <StackedShare
                  segments={[
                    { label: 'Satsa på', value: tiers.satsa, color: TIER_COLORS.satsa },
                    { label: 'Neutralt', value: tiers.neutral, color: TIER_COLORS.neutral },
                    { label: 'Skär ner', value: tiers['skar-ner'], color: TIER_COLORS['skar-ner'] },
                  ]}
                  format={(n) => kr(n)}
                />
              </div>
            </GlassCard>
          </Grid>
        </div>

        {matInsikt && (
          <>
            <RuleHeading>Slutsats</RuleHeading>
            <GlassCard accent className="space-y-1.5">
              <h3 className="text-[16px] leading-snug font-semibold text-white">
                {matInsikt.title}
              </h3>
              <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">{matInsikt.body}</p>
            </GlassCard>
          </>
        )}

        {/* ── Systemstatus ────────────────────────────────────────── */}
        <RuleHeading>Systemstatus</RuleHeading>
        <GlassCard className="!p-0 overflow-hidden">
          <ul className="divide-y divide-[var(--hair)]">
            {moduler.map((m) => (
              <li key={m.href}>
                <Link
                  href={m.href}
                  className="flex items-center gap-3 px-4 py-3.5 transition-colors duration-150 active:bg-white/[0.05] lg:hover:bg-white/[0.04]"
                >
                  <span
                    aria-hidden
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{
                      background: m.rader > 0 ? 'var(--accent)' : 'var(--ink-3)',
                      boxShadow: m.rader > 0 ? '0 0 8px 0 rgb(var(--accent-rgb) / 0.9)' : 'none',
                    }}
                  />
                  <span className="flex-1 text-[15px] text-white">{m.namn}</span>
                  <span className="tnum text-[13px] text-[var(--ink-2)]">
                    {m.rader > 0 ? `${m.rader} ${m.enhet}` : 'tom'}
                  </span>
                  <IconArrowRight className="w-4 h-4 text-[var(--ink-3)]" />
                </Link>
              </li>
            ))}
          </ul>
        </GlassCard>

        {tomt && (
          <p className="px-1 pt-4 pb-2 text-[13px] leading-relaxed text-[var(--ink-3)]">
            Allt är tomt än. Instrumenten står kvar ändå — de visar streck där siffran saknas i
            stället för att gissa, och fylls i takt med att du matar in något. Börja var du vill.
          </p>
        )}
      </Block>
    </Shell>
  );
}

/* ------------------------------------------------------------------ */

function Kpi({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="micro !text-[10px]">{label}</span>
      <span className="tnum text-[20px] leading-tight font-semibold text-white sm:text-[24px]">
        <Siffra>{value}</Siffra>
      </span>
      <span className="text-[11px] leading-snug text-[var(--ink-3)]">{sub}</span>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="micro !text-[10px]">{label}</span>
      <span className="tnum text-[17px] font-semibold text-white">
        <Siffra>{value}</Siffra>
      </span>
    </div>
  );
}

function Pil({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="shrink-0 text-[12px] font-semibold tracking-[0.08em] uppercase"
      style={{ color: 'var(--accent)' }}
    >
      Öppna
    </Link>
  );
}

function KontoLank() {
  return (
    <Link href="/konto" prefetch className="p-2 text-[15px] font-medium" style={{ color: 'var(--accent)' }}>
      Konto
    </Link>
  );
}

function halsning(): string {
  // Svensk tid: servern, som ritar första bilden, går på UTC.
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Stockholm', hour: '2-digit', hourCycle: 'h23' }).format(),
  );
  if (hour < 5) return 'Sent uppe.';
  if (hour < 10) return 'God morgon.';
  if (hour < 14) return 'God förmiddag.';
  if (hour < 18) return 'God eftermiddag.';
  if (hour < 23) return 'God kväll.';
  return 'Sent uppe.';
}
