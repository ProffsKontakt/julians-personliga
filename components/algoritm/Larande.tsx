'use client';

import { useEffect, useState } from 'react';
import { GlassCard, Row, SectionTitle, Tabs } from '@/components/ui';
import { BREDD, VIDARE } from '@/lib/algoritm/bredd-tal';
import type { Larsvar } from '@/lib/algoritm/larhamta';
import { MINST_PERIODER, omdome, SKALNAMN, type Larande } from '@/lib/algoritm/larande';
import { REGLER, SKUGGSTART } from '@/lib/algoritm/skuggor';
import { num, pct } from '@/lib/utils';

const datum = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Stockholm' });
const rost = (v: number | null) => (
  <span className={v !== null && v < 0 ? 'text-[#ff6b4a]' : ''}>{v === null ? 'saknas' : pct(v).replace(/\s?%/, '\u00a0pe')}</span>
);
const Fot = ({ children }: { children: React.ReactNode }) => <p className="tnum px-1 text-[12px] leading-relaxed text-[var(--ink-3)]">{children}</p>;

/**
 * Lär den sig? Hämtas efter kontot, eftersom många kurser ska läsas. `nyckel` byts när en omgång blivit
 * klar, så att sidan läser om.
 */
export default function Larandet({ nyckel }: { nyckel: string }) {
  const [svar, setSvar] = useState<Larsvar | null>(null);
  const [fel, setFel] = useState<string | null>(null);
  const [forsok, setForsok] = useState(0);
  useEffect(() => {
    let kvar = true;
    setFel(null);
    fetch('/api/kapital/algoritm/larande', { method: 'POST' })
      .then(async (res) => {
        const ut = await res.json();
        if (!res.ok) throw new Error(ut.message);
        if (kvar) setSvar(ut);
      })
      .catch((e) => kvar && setFel(e instanceof Error && !(e instanceof TypeError) ? e.message : 'Betygen gick inte att läsa. Kontrollera uppkopplingen.'));
    return () => {
      kvar = false;
    };
  }, [nyckel, forsok]);

  return (
    <>
      {fel && (
        <GlassCard>
          <p role="alert" className="text-[14px] leading-relaxed text-white/75">{fel}</p>
          <button type="button" onClick={() => setForsok((n) => n + 1)} className="mt-2 text-[14px] font-medium text-[var(--accent)]">Försök igen</button>
        </GlassCard>
      )}
      {!svar && !fel && <p role="status" className="px-1 py-2 text-[14px] text-[var(--ink-2)]">Mäter betygen mot världsindex…</p>}
      {svar && (
        <>
          <Bredden b={svar.bredd} />
          <Betygen s={svar} />
          <Skuggorna s={svar} />
          <Facit s={svar} />
          <Kraven s={svar} />
        </>
      )}
    </>
  );
}

/** Hur det gått för betygen, per tidsrymd. Samma vy för de breda betygen och för dem efter sökningarna. */
function Matningen({ larande, antal, forsta, topp, alla }: { larande: Larande; antal: number; forsta: string; topp: string; alla: string }) {
  const [h, setH] = useState<'7' | '28' | '84'>('28');
  const m = larande[Number(h) as 7 | 28 | 84];
  return (
    <>
      <Tabs value={h} onChange={setH} options={[['7', 'En vecka'], ['28', 'Fyra veckor'], ['84', 'Tolv veckor']] as const} />
      {m.perioder === 0 ? (
        <p className="tnum text-[14px] leading-relaxed text-[var(--ink-2)]">
          {num(antal)} betyg är satta sedan {datum(forsta)}. Inget av dem är {h} dagar gammalt än.
        </p>
      ) : (
        <>
          <ul className="-mx-4 divide-y divide-[var(--hair)]">
            <li><Row label={`Modellens ${topp} högsta`} sub="snitt mot världsindex" value={rost(m.topp.modell)} /></li>
            <li><Row label={`Poängens ${topp} högsta`} sub="samma aktier, utan AI" value={rost(m.topp.poang)} /></li>
            <li><Row label={alla} sub="det slumpen hade gett" value={rost(m.topp.alla)} /></li>
          </ul>
          {[m.trodde, m.tvivlade].map(
            (g, i) =>
              g && (
                <p key={i} className="tnum text-[13px] leading-relaxed text-[var(--ink-2)]">
                  {i === 0 ? 'Den trodde på' : 'Den tvivlade på'} {num(g.antal)} och gav dem {num(g.sagt)} % chans i snitt. {num(g.slog)} % slog index.
                </p>
              ),
          )}
          <p className="tnum text-[12px] leading-relaxed text-[var(--ink-3)]">
            {num(m.betyg)} betyg i {m.perioder} {m.perioder === 1 ? 'period' : 'skilda perioder'}. Pe är procentenheter.
            {m.perioder < MINST_PERIODER && ' Det är för få perioder för att säga något än.'}
          </p>
        </>
      )}
    </>
  );
}

const Betygslista = ({ rubrik, rader }: { rubrik: string; rader: { papper: string; namn: string; under: string; betyg: number }[] }) => (
  <details className="group text-[13px] leading-relaxed text-[var(--ink-2)]">
    <summary className="cursor-pointer list-none py-1 font-medium text-[var(--accent)]">{rubrik}</summary>
    <ul className="mt-1 space-y-1.5">
      {rader.map((r) => (
        <li key={r.papper} className="flex justify-between gap-3">
          <span className="min-w-0">{r.namn} <span className="tnum text-[var(--ink-3)]">{r.under}</span></span>
          <span className="tnum shrink-0 text-white">{num(r.betyg)} %</span>
        </li>
      ))}
    </ul>
  </details>
);

function Bredden({ b }: { b: Larsvar['bredd'] }) {
  return (
    <>
      <SectionTitle>Den breda granskningen</SectionTitle>
      <GlassCard className="space-y-3">
        {b ? (
          <>
            <Matningen larande={b.larande} antal={b.antal} forsta={b.forsta} topp="tjugo" alla="Alla betygsatta aktier" />
            <Betygslista
              rubrik={`Visa de ${b.senaste.rader.length} högsta av ${num(b.senaste.antal)} från ${datum(b.senaste.dag)}`}
              rader={b.senaste.rader.map((r) => ({ papper: r.papper, namn: r.namn, under: r.lagst === r.hogst ? '' : `${r.lagst} till ${r.hogst}`, betyg: r.snitt }))}
            />
          </>
        ) : (
          <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">
            Ingen är gjord än. Från och med nästa omgång får upp till {BREDD} aktier betyg innan de {VIDARE} högsta granskas närmare.
          </p>
        )}
      </GlassCard>
      <Fot>
        En billig modell läser siffror och rubriker om de största bolagen och betygsätter var och en tre gånger. Betyget är snittet. De {VIDARE} högsta går vidare till sökningarna.
      </Fot>
    </>
  );
}

function Betygen({ s }: { s: Larsvar }) {
  return (
    <>
      <SectionTitle>Betygen efter sökningarna</SectionTitle>
      <GlassCard className="space-y-3">
        {s.antal === 0 ? (
          <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">
            Inga betyg är satta än. Från och med nästa omgång får varje aktie som gått vidare ett nytt betyg när nyheterna är lästa, även de som inte köps.
          </p>
        ) : (
          <Matningen larande={s.larande} antal={s.antal} forsta={s.forsta!} topp="tre" alla="Alla som gått vidare" />
        )}
        <p className="tnum text-[13px] leading-relaxed text-[var(--ink-2)]">
          <span className="text-white">Högst {num(s.tak.tak * 100)} % i en aktie just nu.</span> {s.tak.varfor}
        </p>
        {s.senaste && (
          <Betygslista
            rubrik={`Visa betygen från ${datum(s.senaste.dag)}`}
            rader={s.senaste.rader.map((r) => ({ papper: r.papper, namn: r.namn, under: r.skal ? SKALNAMN[r.skal] : '', betyg: r.sannolikhet }))}
          />
        )}
      </GlassCard>
      <Fot>Betyget är hur troligt modellen tror att det är att aktien slår världsindex på fyra veckor. Betyg och utfall går inte att ändra i efterhand.</Fot>
    </>
  );
}

function Skuggorna({ s }: { s: Larsvar }) {
  return (
    <>
      <SectionTitle>Skuggkontona</SectionTitle>
      <GlassCard className={s.skuggor ? '!p-0 overflow-hidden' : ''}>
        {s.skuggor ? (
          <ul className="divide-y divide-[var(--hair)]">
            {s.skuggor.map((k) => {
              const r = REGLER.find((x) => x.id === k.id)!;
              return (
                <li key={k.id}>
                  <Row
                    label={r.namn}
                    sub={`${r.text} ${k.innehav} innehav, ${k.avslutade} avslut.`}
                    value={
                      <span className="flex flex-col items-end">
                        <span className={k.utveckling < 0 ? 'text-[#ff6b4a]' : ''}>{pct(k.utveckling)}</span>
                        <span className="text-[12px] whitespace-nowrap text-[var(--ink-3)]">index {pct(k.index)}</span>
                      </span>
                    }
                  />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">
            {s.antal === 0 && !s.bredd ? 'De börjar handla efter första omgången med betyg.' : 'För många kurser saknas just nu för att räkna rätt.'}
          </p>
        )}
      </GlassCard>
      <Fot>
        Fem konton på {num(SKUGGSTART)} dollar handlar samma dagar och med samma avgifter, efter regler som är bestämda i förväg. De kostar inget extra. Det första väljer bland dem
        som gått vidare, de andra bland alla betygsatta. Slår modellen inte poängen och slumpen är den inte värd sin kostnad.
      </Fot>
    </>
  );
}

function Facit({ s }: { s: Larsvar }) {
  const [antal, setAntal] = useState(5);
  if (s.facit.length === 0) return null;
  return (
    <>
      <SectionTitle>Slog teserna in?</SectionTitle>
      <GlassCard>
        <ul className="space-y-4">
          {s.facit.slice(0, antal).map((f) => (
            <li key={f.post} className="text-[13px] leading-relaxed text-[var(--ink-2)]">
              <p className="flex justify-between gap-3 text-[15px] font-medium text-white">
                {f.namn}
                <span className="tnum shrink-0">{rost(f.motIndex)}</span>
              </p>
              <p className="text-[var(--ink-3)]">{omdome(f)}. Såld {datum(f.dag)}.</p>
              <p className="mt-1">{f.varfor}</p>
              <p className="mt-1"><span className="text-white">Lärdom:</span> {f.lardom}</p>
            </li>
          ))}
        </ul>
        {s.facit.length > antal && (
          <button type="button" onClick={() => setAntal((n) => n + 20)} className="mt-3 py-1 text-[14px] font-medium text-[var(--accent)]">Visa äldre</button>
        )}
      </GlassCard>
      <Fot>Affärens resultat mot världsindex under samma dagar, i procentenheter. Tesen bedöms av modellen, resultatet räknas i kod.</Fot>
    </>
  );
}

function Kraven({ s: { krav } }: { s: Larsvar }) {
  const klara = krav.filter((k) => k.klart).length;
  return (
    <>
      <SectionTitle>Redo för riktiga pengar?</SectionTitle>
      <GlassCard className="space-y-3">
        <p className="tnum text-[17px] font-semibold text-white">{klara === krav.length ? 'Alla krav är uppfyllda' : `Nej, ${klara} av ${krav.length} krav är uppfyllda`}</p>
        <ul className="space-y-3">
          {krav.map((k) => (
            <li key={k.text} className="flex gap-3 text-[13px] leading-relaxed text-[var(--ink-2)]">
              <span className={`w-11 shrink-0 font-medium ${k.klart ? 'text-[var(--accent)]' : 'text-[var(--ink-3)]'}`}>{k.klart ? 'Klart' : 'Inte än'}</span>
              <span className="tnum min-w-0">
                <span className="text-white">{k.text}</span> {k.nu}
              </span>
            </li>
          ))}
        </ul>
      </GlassCard>
      <Fot>Kraven är bestämda i förväg. Även när alla är uppfyllda lägger appen aldrig en order.</Fot>
    </>
  );
}
