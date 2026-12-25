'use client';

import { Block } from 'konsta/react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { LineChart } from '@/components/charts';
import Shell from '@/components/Shell';
import { GlassCard, Row, SectionTitle, Tabs } from '@/components/ui';
import { REGEL, type Periodnamn, type Simulering } from '@/lib/simulering/regel';
import { kr, num, pct } from '@/lib/utils';

const PERIODER = [
  ['prov', 'Slutprovet'],
  ['fore', 'Åren före'],
  ['allt', 'Hela tiden'],
] as const;

const procent = (v: number) => `${num(v, 1)}\u00a0%`;
const manad = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString('sv-SE', { month: 'long', year: 'numeric', timeZone: 'Europe/Stockholm' });

export default function SimuleringPage() {
  const [sim, setSim] = useState<Simulering | null>(null);
  const [fel, setFel] = useState<{ text: string; igen: boolean } | null>(null);
  const [forsok, setForsok] = useState(0);

  useEffect(() => {
    let kvar = true;
    fetch('/api/kapital/simulering')
      .then(async (r) => {
        const kropp = await r.json();
        if (!kvar) return;
        if (r.ok) setSim(kropp);
        else setFel({ text: kropp.message, igen: r.status === 502 });
      })
      .catch(() => kvar && setFel({ text: 'Testet gick inte att hämta. Kontrollera uppkopplingen.', igen: true }));
    return () => {
      kvar = false;
    };
  }, [forsok]);

  return (
    <Shell title="Handelstest" subtitle="En trendregel mot världsindex">
      <Block className="!mt-3 !mb-0 space-y-3">
        <Link href="/kapital" prefetch className="inline-block py-1 text-[14px] font-medium text-[var(--accent)]">
          Till Kapital
        </Link>
        {fel ? (
          <GlassCard>
            <p role="alert" className="text-[14px] leading-relaxed text-white/75">{fel.text}</p>
            {fel.igen && (
              <button
                type="button"
                onClick={() => {
                  setFel(null);
                  setForsok((n) => n + 1);
                }}
                className="mt-2 text-[14px] font-medium text-[var(--accent)]"
              >
                Försök igen
              </button>
            )}
          </GlassCard>
        ) : sim ? (
          <Resultat sim={sim} />
        ) : (
          <p role="status" className="px-1 py-4 text-[14px] text-[var(--ink-2)]">Hämtar kurser sedan 1997 och räknar…</p>
        )}
      </Block>
    </Shell>
  );
}

function Resultat({ sim }: { sim: Simulering }) {
  const [vy, setVy] = useState<Periodnamn>('prov');
  const { prov } = sim.perioder;
  const p = sim.perioder[vy];
  const punkter = sim.kurva.filter((k) => k.datum >= p.fran && (vy !== 'fore' || k.datum <= prov.fran));
  // Slutprovet börjar om på 100 kronor. De andra räknas från starten, med första köpets avgift.
  const bas = vy === 'prov' ? punkter[0] : { regel: 100, index: 100 };
  const vann = prov.regel.perAr > prov.index.perAr;

  return (
    <>
      <GlassCard accent hero className="space-y-2">
        <h2 className="text-[22px] leading-tight font-semibold text-white">
          {vann ? 'Regeln slog världsindex i slutprovet' : 'Regeln förlorade mot världsindex'}
        </h2>
        <p className="tnum text-[15px] leading-relaxed text-[var(--ink-2)]">
          I slutprovet, från {manad(REGEL.prov)}, gav regeln {procent(prov.regel.perAr)} per år och världsindex {procent(prov.index.perAr)}.
          Som värst föll regeln {procent(-prov.regel.varstaFall)} och index {procent(-prov.index.varstaFall)}.
        </p>
      </GlassCard>

      <Tabs value={vy} onChange={setVy} options={PERIODER} />
      <GlassCard className="space-y-4">
        <h3 className="micro">Vad 100 kronor blev</h3>
        <LineChart
          key={vy}
          format={(v) => kr(v)}
          namn={['Regeln', 'Världsindex']}
          data={punkter.map((k) => ({
            t: Date.parse(k.datum),
            value: (k.regel / bas.regel) * 100,
            ref: (k.index / bas.index) * 100,
            label: manad(k.datum),
          }))}
        />
        <Tabell
          rubriker={['Per år', 'Värsta fall']}
          rader={[
            ['Regeln', procent(p.regel.perAr), procent(p.regel.varstaFall)],
            ['Världsindex', procent(p.index.perAr), procent(p.index.varstaFall)],
            ['Samma fonder utan regeln', procent(p.utanRegel.perAr), procent(p.utanRegel.varstaFall)],
          ]}
        />
      </GlassCard>

      <SectionTitle>Var det tur?</SectionTitle>
      <GlassCard className="space-y-3">
        <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">
          Samma regel med kortare och längre trend. Valet stod på {REGEL.manader} månader innan något räknades.
        </p>
        <Tabell
          rubriker={['Åren före', 'Slutprovet']}
          rader={[
            ...sim.langder.map((l) => [`${l.manader} månader`, procent(l.fore), procent(l.prov)] as const),
            ['Världsindex', procent(sim.perioder.fore.index.perAr), procent(prov.index.perAr)],
          ]}
        />
      </GlassCard>

      <SectionTitle>Det regeln säger nu</SectionTitle>
      <GlassCard className="!p-0 overflow-hidden">
        <ul className="divide-y divide-[var(--hair)]">
          {sim.lage.fonder.map((f) => (
            <li key={f.namn}>
              <Row
                label={f.namn}
                sub={`${pct(f.avstand)} mot snittet`}
                value={<span className={f.ager ? 'text-[var(--accent)]' : 'text-[var(--ink-2)]'}>{f.ager ? 'Äg' : 'Stå utanför'}</span>}
              />
            </li>
          ))}
        </ul>
      </GlassCard>
      <p className="px-1 text-[12px] leading-relaxed text-[var(--ink-3)]">
        Efter månadsslutet {sim.lage.datum}. Det är vad testet skulle göra, inte ett råd. Appen lägger aldrig en order.
      </p>

      <SectionTitle>Så räknas det</SectionTitle>
      <GlassCard>
        <ul className="list-disc space-y-2 pl-4 text-[14px] leading-relaxed text-[var(--ink-2)]">
          <li>
            Fem breda fonder med en femtedel var. En fond ägs när kursen vid månadsslutet ligger över snittet av de {REGEL.manader} senaste
            månadssluten. Annars ligger den delen som kontanter utan ränta, vilket missgynnar regeln något.
          </li>
          <li>Affären görs dagen efter beskedet. Varje affär kostar {procent(REGEL.kostnad * 100)} av beloppet.</li>
          <li className="tnum">
            Regeln bytte läge {num(sim.bytenPerAr, 0)} gånger per år, och avgifterna tog {procent(sim.kostnadPerAr)} om året.
          </li>
          <li>
            Allt är i kronor och med utdelningar. Världsindex är USA, Europa och Asien med de vikter de hade 1999, utan att något säljs.
          </li>
          <li>
            Fonderna är gamla amerikanska, för att testet ska få med it-kraschen och finanskrisen. De går inte att köpa här. Skatten är inte
            med.
          </li>
          <li>Kurser från Tiingo till och med {sim.till}, valutor från ECB.</li>
        </ul>
      </GlassCard>
    </>
  );
}

function Tabell({ rubriker, rader }: { rubriker: [string, string]; rader: (readonly [string, string, string])[] }) {
  return (
    <table className="tnum w-full text-[14px]">
      <thead>
        <tr className="text-[12px] text-[var(--ink-3)]">
          <th scope="col" className="sr-only">Vad</th>
          {rubriker.map((r) => (
            <th key={r} scope="col" className="pb-1.5 text-right font-normal">{r}</th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-[var(--hair)]">
        {rader.map(([namn, a, b]) => (
          <tr key={namn}>
            <th scope="row" className="py-2.5 pr-2 text-left font-normal text-[var(--ink-2)]">{namn}</th>
            <td className="py-2.5 text-right font-medium whitespace-nowrap text-white">{a}</td>
            <td className="py-2.5 pl-3 text-right font-medium whitespace-nowrap text-white">{b}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
