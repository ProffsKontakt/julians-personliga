'use client';

import { Block } from 'konsta/react';
import { useMemo } from 'react';
import { BarList, ColumnChart } from '@/components/charts';
import Periodval from '@/components/foretag/Periodval';
import { useForetag } from '@/components/foretag/Ram';
import { GlassCard, Grid, RuleHeading, StatTile } from '@/components/ui';
import { businessByMonth, pipelineByStatus, summarizeBusiness } from '@/lib/analytics';
import { arManad } from '@/lib/fastakostnader';
import { STATUS_META } from '@/lib/foretag';
import { kr, monthLabel, num } from '@/lib/utils';

export default function OversiktPage() {
  const { deals, fixedCosts, manad: nu, manader: valbara, vald, setVald } = useForetag();
  const manad = vald && arManad(vald) ? vald : nu;
  const period = useMemo(() => summarizeBusiness(deals, fixedCosts, manad), [deals, fixedCosts, manad]);
  const totalt = useMemo(() => summarizeBusiness(deals, fixedCosts), [deals, fixedCosts]);
  const manader = useMemo(() => businessByMonth(deals, fixedCosts), [deals, fixedCosts]);
  const pipeline = useMemo(() => pipelineByStatus(deals), [deals]);

  return (
    <Block className="!mt-0 !mb-0 !px-4 lg:!px-0">
      <Periodval value={manad} onChange={setVald} manader={valbara} />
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
            {period.antalUtanKostnad > 0 &&
              ` ${kr(period.omsattningUtanKostnad)} i ${period.antalUtanKostnad} ${period.antalUtanKostnad === 1 ? 'affär' : 'affärer'} har okänd kostnad och ingår inte i täckningsbidraget.`}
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
    </Block>
  );
}
