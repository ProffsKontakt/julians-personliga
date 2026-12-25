'use client';

import { Block, Button } from 'konsta/react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { BarList, ColumnChart, Mattstock } from '@/components/charts';
import { Val } from '@/components/foretag/falt';
import MalForm from '@/components/foretag/MalForm';
import { useForetag } from '@/components/foretag/Ram';
import { RaderaKnapp } from '@/components/sparning';
import { EmptyState, GlassCard, Grid, RuleHeading, StatTile } from '@/components/ui';
import { aktuelltMal, mallage, type Mallage } from '@/lib/mal';
import { useStore } from '@/lib/store';
import type { Mal } from '@/lib/types';
import { kr, monthLabel, num, today } from '@/lib/utils';

const procent = (n: number) => `${n.toFixed(0)}\u00a0%`;
const affarer = (n: number) => {
  const antal = Math.ceil(n);
  return `ca ${num(antal)} ${antal === 1 ? 'affär' : 'affärer'}`;
};

export default function MalPage() {
  const { state, activeCompany, saveMal, removeMal } = useStore();
  const { deals, fixedCosts, manad } = useForetag();
  const bolag = activeCompany?.id ?? '';
  const mal = useMemo(() => state.mal.filter((m) => m.companyId === bolag), [state.mal, bolag]);
  const [valt, setValt] = useState<string | null>(null);
  const visat = mal.find((m) => m.id === valt) ?? aktuelltMal(mal, manad);
  const idag = today();
  const lage = useMemo(
    () => (visat ? mallage(visat, deals, fixedCosts, idag) : null),
    [visat, deals, fixedCosts, idag],
  );

  const [oppen, setOppen] = useState(false);
  const [andras, setAndras] = useState<Mal | undefined>();
  const [omgang, setOmgang] = useState(0);
  const oppna = (m?: Mal) => {
    setAndras(m);
    setOppen(true);
  };

  return (
    <>
      <Block className="!mt-0 !mb-0 !px-4 lg:!px-0">
        {!visat || !lage ? (
          <div className="mt-6">
            <EmptyState
              title="Inget mål satt"
              body="Sätt ett ordervärde för en period, och gärna en marginal. Sidan visar om takten räcker, och vad som saknas."
              action={
                <Button rounded className="btn-tron mt-2" onClick={() => oppna()}>
                  Sätt ett mål
                </Button>
              }
            />
          </div>
        ) : (
          <>
            <RuleHeading
              action={
                <button
                  onClick={() => oppna()}
                  className="text-[12px] font-semibold tracking-[0.08em] uppercase"
                  style={{ color: 'var(--accent)' }}
                >
                  Nytt mål
                </button>
              }
            >
              {visat.namn}
            </RuleHeading>
            {mal.length > 1 && (
              <div className="mb-3">
                <Val
                  label="Visa"
                  value={visat.id}
                  onChange={setValt}
                  options={mal.map((m) => [m.id, m.namn] as const)}
                />
              </div>
            )}
            <Laget mal={visat} lage={lage} manad={manad} />
            <div className="mt-5 flex items-center justify-center">
              <Button rounded outline className="!w-auto px-6" onClick={() => oppna(visat)}>
                Ändra målet
              </Button>
              <RaderaKnapp
                etikett={`Ta bort målet ${visat.namn}`}
                fraga={`Målet ${visat.namn} försvinner. Delar du bolaget med någon försvinner det även där. Affärer och kostnader påverkas inte.`}
                onRadera={() => removeMal(visat.id)}
              />
            </div>
          </>
        )}
      </Block>

      <MalForm
        key={andras?.id ?? `mal-${bolag}-${omgang}`}
        opened={oppen}
        initial={andras}
        bolag={bolag}
        upptagna={mal.filter((m) => m.id !== andras?.id).map((m) => m.namn)}
        onClose={() => setOppen(false)}
        onSave={async (m) => {
          if (!(await saveMal(m))) return false;
          setValt(m.id);
          setOppen(false);
          setAndras(undefined);
          setOmgang((n) => n + 1);
          return true;
        }}
      />
    </>
  );
}

function Laget({ mal, lage: l, manad }: { mal: Mal; lage: Mallage; manad: string }) {
  const andel = l.vunnet / mal.ordervarde;
  const natt = l.kvar === 0;
  const slut = l.manaderKvar === 0;
  const period = `${monthLabel(mal.start)} till ${monthLabel(mal.slut)}`;

  return (
    <>
      <GlassCard hero accent className="flex flex-col gap-3 p-5 lg:p-7">
        <span className="micro">{natt ? 'Målet är nått' : slut ? 'Fattades vid periodens slut' : 'Kvar till målet'}</span>
        <span className="tnum text-[34px] leading-[1.02] font-semibold sm:text-[56px]" style={{ color: 'var(--accent)' }}>
          {kr(natt ? l.vunnet : l.kvar)}
        </span>
        <Mattstock
          andel={andel}
          streck={l.tid}
          etikett={`${procent(andel * 100)} av målet är vunnet, ${procent(l.tid * 100)} av tiden har gått`}
        />
        <p className="max-w-[52ch] text-[13px] leading-relaxed text-[var(--ink-2)]">
          {kr(l.vunnet)} av {kr(mal.ordervarde)} är vunnet: {procent(andel * 100)} av målet, när{' '}
          {procent(l.tid * 100)} av tiden har gått (strecket). Perioden är {period}.
        </p>
      </GlassCard>

      {!natt && l.behov && (
        <>
          <RuleHeading>Takt per månad</RuleHeading>
          <GlassCard>
            {l.takt ? (
              <BarList
                data={[
                  {
                    label: l.takt.manader === 1 ? 'Senaste hela månaden' : `Senaste ${l.takt.manader} hela månaderna`,
                    value: l.takt.varde,
                    formatted: kr(l.takt.varde),
                    meta: affarer(l.takt.antal),
                  },
                  {
                    label: 'Behövs från och med nu',
                    value: l.behov.varde,
                    formatted: kr(l.behov.varde),
                    meta: l.behov.antal !== undefined ? affarer(l.behov.antal) : undefined,
                  },
                ]}
              />
            ) : (
              <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">
                Det behövs {kr(l.behov.varde)} i månaden. Någon takt att jämföra med finns först
                efter en hel månad med vunna affärer.
              </p>
            )}
            {l.prognos !== undefined && (
              <p className="hair-t mt-4 pt-3 text-[13px] leading-relaxed text-[var(--ink-2)]">
                I nuvarande takt slutar perioden på {kr(l.prognos)}, {procent((l.prognos / mal.ordervarde) * 100)} av
                målet.
              </p>
            )}
          </GlassCard>
        </>
      )}

      <RuleHeading>Marginal</RuleHeading>
      <Grid>
        <StatTile
          label="Marginal hittills"
          value={l.marginal !== undefined ? procent(l.marginal) : '–'}
          hint={
            l.marginal === undefined
              ? 'Kräver vunna affärer och fasta kostnader'
              : mal.marginal !== undefined
                ? `Målet är ${procent(mal.marginal)}`
                : 'Inget mål satt'
          }
          emphasis="stor"
          className="col-span-1 sm:col-span-2 lg:col-span-3"
        />
        <StatTile
          label="Resultat hittills"
          value={l.resultat !== undefined ? kr(l.resultat) : '–'}
          hint={l.resultat === undefined ? 'Kräver vunna affärer och fasta kostnader' : 'Efter fasta kostnader'}
          emphasis="stor"
          className="col-span-1 sm:col-span-2 lg:col-span-3"
        />
        <StatTile
          label="Täckningsgrad hittills"
          value={l.tg !== undefined ? procent(l.tg) : '–'}
          emphasis="stor"
          className="col-span-1 sm:col-span-2 lg:col-span-3"
        />
        <StatTile
          label="Behövs på resten"
          value={l.tgResten !== undefined ? procent(l.tgResten) : '–'}
          hint={
            l.tgResten !== undefined
              ? 'Täckningsgrad på allt som återstår'
              : mal.marginal === undefined
                ? 'Kräver ett marginalmål'
                : natt || slut
                  ? 'Inget återstår att sälja'
                  : 'Kräver en hel månad med fasta kostnader'
          }
          emphasis="stor"
          className="col-span-1 sm:col-span-2 lg:col-span-3"
        />
      </Grid>
      {l.tgResten !== undefined && (
        <p className="mt-3 px-1 text-[12px] leading-relaxed text-[var(--ink-3)]">
          Räknat på att målet nås och att de fasta kostnaderna ligger kvar på {kr(l.fastaPerManad!)} i
          månaden. Anställer ni måste täckningsgraden bli högre.
        </p>
      )}

      {l.utanKostnad > 0 && (
        <p className="mt-3 px-1 text-[12px] leading-relaxed text-[var(--ink-3)]">
          {l.utanKostnad} {l.utanKostnad === 1 ? 'affär' : 'affärer'} har okänd kostnad. De räknas som
          vunna men ger inget täckningsbidrag, så resultat och marginal är för låga tills kostnaden är känd.
        </p>
      )}

      {l.tveksamma.length > 0 && (
        <GlassCard className="mt-3">
          <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">
            De fasta kostnaderna för {l.tveksamma.map(monthLabel).join(', ')} är under hälften av
            månaden före. Saknas något där är marginalen för hög.{' '}
            <Link href="/foretag/kostnader" style={{ color: 'var(--accent)' }}>
              Visa kostnaderna
            </Link>
          </p>
        </GlassCard>
      )}

      {l.manader.length > 0 && (
        <>
          <RuleHeading>Vunnet per månad</RuleHeading>
          <GlassCard>
            <ColumnChart
              data={l.manader.map((m) => ({
                label: m.manad === manad ? `${monthLabel(m.manad)}, hittills` : monthLabel(m.manad),
                value: m.varde,
              }))}
              format={(n) => kr(n)}
            />
            <p className="hair-t mt-4 pt-3 text-[12px] leading-relaxed text-[var(--ink-3)]">
              {kr(l.fakturerat)} av det vunna är fakturerat. {kr(l.vunnet - l.fakturerat)} är det inte än.
            </p>
          </GlassCard>
        </>
      )}
    </>
  );
}
