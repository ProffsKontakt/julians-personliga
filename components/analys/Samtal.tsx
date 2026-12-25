'use client';

import { Button } from 'konsta/react';
import { Fragment, useState } from 'react';
import { Textfalt, Valj } from '@/components/falt';
import { IconSparkle, IconWarning } from '@/components/icons';
import { Hanvisning } from '@/components/marknad/Kallor';
import { Text } from '@/components/marknad/Omvarldsvy';
import Skrivfalt from '@/components/Skrivfalt';
import { RaderaKnapp } from '@/components/sparning';
import { Chip, GlassCard, SectionTitle } from '@/components/ui';
import { delaBedomning, type Bedomning } from '@/lib/analys/svar';
import type { Analys } from '@/lib/analys/tolka';
import { HOGST_TECKEN } from '@/lib/analys/underlag';
import type { Fraga } from '@/lib/marknad/lager';
import { HORISONT_MAX } from '@/lib/marknad/tipsfraga';
import { num, pct, today } from '@/lib/utils';
import Svarstext from './Svarstext';
import type { useSamtal } from './useSamtal';
import type { Pagar } from './useStromsvar';

export const BEDOMNING: Record<Bedomning, [string, string]> = {
  kop: ['Köp', 'var(--accent)'],
  vanta: ['Vänta', 'var(--ink-2)'],
  avsta: ['Avstå', '#ff6b4a'],
};

export const HUVUDFRAGA = 'Är det här en bra investering för mig?';
const FORSLAG = {
  aktie: [
    HUVUDFRAGA,
    'Vad måste stämma för att kursen ska vara rimlig?',
    'Vad talar starkast emot?',
    'Hur står den sig mot konkurrenterna?',
    'Hur har vinsten utvecklats de senaste fem åren?',
  ],
  fond: [
    HUVUDFRAGA,
    'Vad äger den som jag redan har?',
    'Finns det en billigare fond som gör samma sak?',
    'Vad talar starkast emot?',
  ],
};

/** Tidsramen styr svaret mer än något annat, så den väljs i stället för att gissas. */
const TIDSRAM: Record<string, [string, [number, number]]> = {
  kort: ['Högst två år', [1, 2]],
  mellan: ['Minst två år', [2, HORISONT_MAX]],
  lang: ['Minst fem år', [5, HORISONT_MAX]],
  mycket: ['Minst tio år', [10, HORISONT_MAX]],
};
const NYCKEL = 'jarvis.tidsram';
const lasTidsram = () => {
  try {
    const v = window.localStorage.getItem(NYCKEL);
    return v && v in TIDSRAM ? v : 'lang';
  } catch {
    return 'lang';
  }
};

const LAGE: Record<Pagar['lage'], string> = {
  tanker: 'Läser siffrorna…',
  soker: 'Söker på webben…',
  skriver: 'Skriver…',
  vantar: 'Svaret skrivs klart på servern…',
};

export default function Samtal({ analys: a, samtal }: { analys: Analys; samtal: ReturnType<typeof useSamtal> }) {
  const { fragor, pagar, forslagTill, fel, fraga, radera } = samtal;
  const [text, setText] = useState('');
  // Visas först efter ett tryck på fliken, så här får telefonens minne läsas direkt.
  const [tidsram, setTidsram] = useState(lasTidsram);
  const stallda = new Set(fragor?.map((f) => f.fraga));
  const forslag = FORSLAG[a.typ === 'aktie' ? 'aktie' : 'fond'].filter((f) => !stallda.has(f));

  const skicka = (f: string, trad?: string) => {
    if (!f.trim() || pagar) return;
    if (!trad) setText('');
    void fraga(f.trim(), TIDSRAM[tidsram][1], trad);
  };

  // En fråga och dess följdfrågor ligger i samma kort. Kortet med det senaste svaret först.
  const tradar = new Map<string, Fraga[]>();
  for (const f of [...(fragor ?? [])].reverse()) tradar.set(f.trad, [f, ...(tradar.get(f.trad) ?? [])]);
  const iTrad = !!pagar?.trad && tradar.has(pagar.trad);

  return (
    <div className="space-y-3">
      <SectionTitle>Fråga om {a.namn}</SectionTitle>
      <GlassCard accent className="space-y-4">
        <Textfalt label="Din fråga" value={text} onChange={(v) => setText(v.slice(0, HOGST_TECKEN))} placeholder="Skriv vad du undrar" />
        <Valj
          label="Pengarna ligger"
          value={tidsram}
          onChange={(v) => {
            setTidsram(v);
            try {
              window.localStorage.setItem(NYCKEL, v);
            } catch {
              /* privat läge */
            }
          }}
          options={Object.entries(TIDSRAM).map(([k, [namn]]) => [k, namn])}
        />
        <Button rounded className="btn-tron" disabled={!!pagar || !text.trim()} onClick={() => skicka(text)}>
          {pagar ? 'Svarar…' : 'Fråga'}
        </Button>
        {!pagar && forslag.length > 0 && <Forslagen fragor={forslag.slice(0, 4)} onValj={skicka} />}
      </GlassCard>

      {fel && (
        <GlassCard className="flex items-start gap-3">
          <IconWarning className="h-5 w-5 shrink-0 text-[#ff6b4a]" />
          <div role="alert">
            <Text>{fel}</Text>
          </div>
        </GlassCard>
      )}

      {pagar && !iTrad && (
        <GlassCard accent className="lang space-y-3">
          <Skrivs pagar={pagar} />
        </GlassCard>
      )}

      {[...tradar].map(([trad, rader], i) => (
        <GlassCard key={trad} className="lang space-y-3">
          {rader.map((f, j) => (
            <Fragment key={f.id}>
              {j > 0 && <hr className="border-[var(--hair)]" />}
              <Svar fraga={f} analys={a} onRadera={() => radera(f.id)} />
            </Fragment>
          ))}
          {pagar?.trad === trad && (
            <>
              <hr className="border-[var(--hair)]" />
              <Skrivs pagar={pagar} />
            </>
          )}
          {!pagar && (
            <Vidare
              key={rader.at(-1)!.id}
              oppen={i === 0}
              vantar={forslagTill === rader.at(-1)!.id}
              fragor={rader.at(-1)!.forslag?.fragor ?? []}
              onFraga={(f) => skicka(f, trad)}
            />
          )}
        </GlassCard>
      ))}

      <p className="px-1 pt-3 text-[12px] leading-relaxed text-[var(--ink-3)]">
        Svaret bygger på siffrorna här, sökningar på webben och din portfölj i andelar, aldrig i kronor. Det kan vara fel.
      </p>
    </div>
  );
}

function Forslagen({ fragor, onValj }: { fragor: string[]; onValj: (f: string) => void }) {
  return (
    <ul className="divide-y divide-[var(--hair)]">
      {fragor.map((f) => (
        <li key={f}>
          <button type="button" onClick={() => onValj(f)} className="tryck w-full py-2.5 text-left text-[14px] text-[var(--accent)]">
            {f}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Svar({ fraga: f, analys: a, onRadera }: { fraga: Fraga; analys: Analys; onRadera: () => Promise<boolean> }) {
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 pt-1 text-[16px] leading-snug font-semibold text-white">{f.fraga}</h3>
        <RaderaKnapp etikett={`Ta bort frågan ${f.fraga}`} fraga="Frågan och svaret försvinner." onRadera={onRadera} className="-mt-1 -mr-1 p-2" />
      </div>
      {f.bedomning && <Chip color={BEDOMNING[f.bedomning][1]}>{BEDOMNING[f.bedomning][0]}</Chip>}
      <Svarstext svar={f.svar} kallor={f.kallor} />
      <Hanvisning nummer={f.kallor.map((_, i) => i + 1)} kallor={f.kallor} />
      <p className="tnum text-[12px] text-[var(--ink-3)]">
        {today(new Date(f.skapad))}, kurs {num(f.kurs, 2)} {f.valuta}
        {today(new Date(f.skapad)) < a.kurs.dag && f.valuta === a.valuta && `. Sedan dess ${pct((a.kurs.senast / f.kurs - 1) * 100)}`}
      </p>
    </>
  );
}

/** Följdfrågorna under det senaste svaret i en tråd. Äldre trådar visar bara en knapp. */
function Vidare({
  oppen,
  vantar,
  fragor,
  onFraga,
}: {
  oppen: boolean;
  vantar: boolean;
  fragor: string[];
  onFraga: (f: string) => void;
}) {
  const [visas, setVisas] = useState(oppen);
  const [text, setText] = useState('');
  if (!visas) {
    return (
      <button type="button" onClick={() => setVisas(true)} className="tryck py-1 text-[14px] font-medium text-[var(--accent)]">
        Fråga vidare
      </button>
    );
  }
  return (
    <section aria-label="Fråga vidare" className="space-y-2 border-t border-[var(--hair)] pt-4">
      <h4 className="micro">Fråga vidare</h4>
      {vantar ? (
        <p role="status" className="py-2 text-[13px] text-[var(--ink-2)]">Tänker ut följdfrågor…</p>
      ) : (
        fragor.length > 0 && <Forslagen fragor={fragor} onValj={onFraga} />
      )}
      <Skrivfalt etikett="Skriv en följdfråga" text={text} setText={setText} hogst={HOGST_TECKEN} upptagen={false} onSkicka={() => onFraga(text)} />
    </section>
  );
}

function Skrivs({ pagar }: { pagar: Pagar }) {
  // Raden med bedömningen kommer först. Den visas som märkning när den är hel.
  const { bedomning, text } = delaBedomning(pagar.svar);
  const halv = !bedomning && /^\s*\**B[A-ZÖ]*:?/.test(text) && text.length < 24;
  return (
    <>
      {pagar.fraga && <h3 className="text-[16px] leading-snug font-semibold text-white">{pagar.fraga}</h3>}
      <p role="status" className="flex items-center gap-2 text-[13px] text-[var(--ink-2)]">
        <IconSparkle className="h-4 w-4 animate-pulse text-[var(--accent)]" />
        {LAGE[pagar.lage]}
      </p>
      {bedomning && <Chip color={BEDOMNING[bedomning][1]}>{BEDOMNING[bedomning][0]}</Chip>}
      {text && !halv && <Svarstext svar={text.replace(/\s?\[\d*\]?$/, '')} kallor={[]} />}
      {pagar.lage !== 'skriver' && (
        <p className="text-[13px] leading-relaxed text-[var(--ink-3)]">
          Det tar upp till ett par minuter. Du kan låsa telefonen, svaret sparas.
        </p>
      )}
    </>
  );
}
