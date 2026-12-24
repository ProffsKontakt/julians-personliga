import type { ReactNode } from 'react';
import { Chip, GlassCard, Inset, SectionTitle } from '@/components/ui';
import type { Omvarldsinnehall } from '@/lib/omvarldsschema';
import type { Kalla } from '@/lib/types';
import { today } from '@/lib/utils';
import { Hanvisning } from './Kallor';

const FORLUST = '#ff6b4a';
const RIKTNING = {
  medvind: ['Medvind', 'var(--accent)'],
  motvind: ['Motvind', FORLUST],
  blandat: ['Blandat', 'var(--ink-2)'],
} as const;
const STYRKA = { stor: 'stor påverkan', mattlig: 'måttlig påverkan', liten: 'liten påverkan' } as const;
const SANNOLIKHET = { troligast: 'Troligast', mojligt: 'Möjligt', svans: 'Osannolikt men dyrt' } as const;
const LAGE = {
  starkt: ['Starkt', 'var(--accent)'],
  neutralt: ['Neutralt', 'var(--ink-2)'],
  svagt: ['Svagt', FORLUST],
} as const;

/** Omvärldsbilden i delar: det som går att handla på först, sedan varför. */
export default function Omvarldsvy({ innehall: i, kallor }: { innehall: Omvarldsinnehall; kallor: Kalla[] }) {
  const idag = today();
  const kalender = i.kalender.filter((k) => k.datum >= idag);
  return (
    <>
      <GlassCard accent className="space-y-3">
        <Text className="text-white">{i.laget}</Text>
        {i.andrat && <Fakta rubrik="Ändrat sedan förra bilden">{i.andrat}</Fakta>}
      </GlassCard>

      {i.handla.length > 0 && (
        <>
          <SectionTitle>Att göra</SectionTitle>
          <div className="space-y-3">
            {i.handla.map((h) => (
              <GlassCard key={h.vad} className="space-y-3">
                <Rubrik>{h.vad}</Rubrik>
                <Text>{h.varfor}</Text>
                <Fakta rubrik="När">{h.nar}</Fakta>
                <Fakta rubrik="Det som talar emot">{h.emot}</Fakta>
                <Hanvisning nummer={h.kallor} kallor={kallor} />
              </GlassCard>
            ))}
          </div>
        </>
      )}

      <SectionTitle>Vad som driver</SectionTitle>
      <div className="space-y-3">
        {i.drivkrafter.map((d) => {
          const [namn, farg] = RIKTNING[d.riktning];
          return (
            <GlassCard key={d.rubrik} className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Chip color={farg}>{namn}</Chip>
                <span className="text-[12px] text-[var(--ink-3)]">{STYRKA[d.styrka]}</span>
              </div>
              <Rubrik>{d.rubrik}</Rubrik>
              <Text>{d.orsak}</Text>
              <Fakta rubrik="Redan inräknat">{d.prisat}</Fakta>
              {d.innehav.length > 0 && <Fakta rubrik="Berör">{d.innehav.join(', ')}</Fakta>}
              <Hanvisning nummer={d.kallor} kallor={kallor} />
            </GlassCard>
          );
        })}
      </div>

      <SectionTitle>Tre vägar framåt</SectionTitle>
      <div className="space-y-3">
        {i.scenarier.map((s) => (
          <GlassCard key={s.namn} className="space-y-3">
            <p className="micro">{SANNOLIKHET[s.sannolikhet]}</p>
            <Rubrik>{s.namn}</Rubrik>
            <Text>{s.vad}</Text>
            <Fakta rubrik="Din portfölj">{s.portfoljen}</Fakta>
            <Fakta rubrik="Tecken att hålla koll på">{s.tecken}</Fakta>
          </GlassCard>
        ))}
      </div>

      {i.innehav.length > 0 && (
        <>
          <SectionTitle>Dina innehav</SectionTitle>
          <GlassCard className="!p-0 overflow-hidden">
            <ul className="divide-y divide-[var(--hair)]">
              {i.innehav.map((h) => {
                const [namn, farg] = LAGE[h.lage];
                return (
                  <li key={h.namn} className="space-y-1.5 px-4 py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0 text-[15px] font-medium text-white">{h.namn}</span>
                      <span className="shrink-0 text-[13px] font-medium" style={{ color: farg }}>
                        {namn}
                      </span>
                    </div>
                    <Text>{h.varfor}</Text>
                    <p className="text-[13px] leading-snug text-[var(--ink-3)]">Bevaka: {h.bevaka}</p>
                  </li>
                );
              })}
            </ul>
          </GlassCard>
        </>
      )}

      {kalender.length > 0 && (
        <>
          <SectionTitle>Kommande datum</SectionTitle>
          <GlassCard className="!p-0 overflow-hidden">
            <ul className="divide-y divide-[var(--hair)]">
              {kalender.map((k) => (
                <li key={k.datum + k.handelse} className="flex gap-4 px-4 py-3">
                  <span className="tnum w-14 shrink-0 text-[13px] font-medium text-[var(--accent)]">
                    {new Date(k.datum).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', timeZone: 'UTC' })}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[14px] text-white">{k.handelse}</span>
                    <span className="block text-[13px] leading-snug text-[var(--ink-3)]">{k.varfor}</span>
                  </span>
                </li>
              ))}
            </ul>
          </GlassCard>
        </>
      )}

      {i.osakert.length > 0 && (
        <>
          <SectionTitle>Osäkert</SectionTitle>
          <GlassCard className="space-y-2">
            {i.osakert.map((o) => (
              <Text key={o}>{o}</Text>
            ))}
          </GlassCard>
        </>
      )}
    </>
  );
}

export function Rubrik({ children }: { children: ReactNode }) {
  return <h3 className="text-[16px] leading-snug font-semibold text-white">{children}</h3>;
}

export function Text({ children, className = 'text-white/75' }: { children: ReactNode; className?: string }) {
  return <p className={`text-[14px] leading-relaxed ${className}`}>{children}</p>;
}

/** Ett namngivet påstående inuti ett kort. */
export function Fakta({ rubrik, children }: { rubrik: string; children: ReactNode }) {
  return (
    <Inset className="px-3.5 py-3">
      <p className="micro mb-1">{rubrik}</p>
      <p className="text-[14px] leading-relaxed text-white/80">{children}</p>
    </Inset>
  );
}
