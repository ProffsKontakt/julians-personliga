'use client';

import { Block, Button } from 'konsta/react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Bolaget, Innehall, Liknande, Poang, Siffror } from '@/components/analys/Delar';
import Kurvkort from '@/components/analys/Kurvkort';
import Samtal, { BEDOMNING, HUVUDFRAGA } from '@/components/analys/Samtal';
import { useSamtal } from '@/components/analys/useSamtal';
import { IconArrowRight, IconSparkle } from '@/components/icons';
import { Text } from '@/components/marknad/Omvarldsvy';
import { avanza } from '@/components/marknad/Papperspanel';
import { usePortfolj } from '@/components/marknad/usePortfolj';
import Shell from '@/components/Shell';
import { GlassCard, Row, SectionTitle, StatTile, Tabs } from '@/components/ui';
import type { Grupp } from '@/lib/analys/grupp';
import type { Analys } from '@/lib/analys/tolka';
import { agande } from '@/lib/exponering';
import { kr, num } from '@/lib/utils';

const TYP: Record<string, string> = { aktie: 'Aktie', etf: 'Börshandlad fond', fond: 'Fond' };

export default function AnalysPage() {
  const { typ, id } = useParams<{ typ: string; id: string }>();
  const [svar, setSvar] = useState<{ analys: Analys; grupp: Grupp | null } | null>(null);
  const [fel, setFel] = useState<string | null>(null);

  const las = useCallback(async () => {
    setFel(null);
    try {
      const res = await fetch(`/api/analys/${typ}/${id}`);
      const s = await res.json();
      if (res.ok) setSvar(s);
      else setFel(s.message ?? 'Uppgifterna gick inte att hämta.');
    } catch {
      setFel('Uppgifterna gick inte att hämta. Kontrollera anslutningen och försök igen.');
    }
  }, [typ, id]);
  useEffect(() => {
    void las();
  }, [las]);

  const a = svar?.analys;
  return (
    <Shell title={a?.namn.replace(/\s*\([^)]*\)/g, '') ?? 'Analys'} subtitle={a ? [TYP[a.typ], a.plats].filter(Boolean).join(' · ') : fel ? undefined : 'Läser…'}>
      <Block className="!mt-3 !mb-0">
        <Link href="/kapital/analys" prefetch className="inline-block py-1 text-[14px] font-medium text-[var(--accent)]">
          Till Analysera
        </Link>
        {fel && (
          <GlassCard className="mt-3 space-y-3">
            <p role="alert" className="text-[14px] leading-relaxed text-white/75">{fel}</p>
            <Button rounded outline onClick={() => void las()}>Försök igen</Button>
          </GlassCard>
        )}
      </Block>
      {svar && <Papper key={svar.analys.id} {...svar} />}
    </Shell>
  );
}

type Vy = 'oversikt' | 'siffror' | 'inuti' | 'fraga';

function Papper({ analys: a, grupp }: { analys: Analys; grupp: Grupp | null }) {
  // Biblioteket leder rakt till frågorna. Pappret ritas först när källan svarat, så adressen finns att läsa.
  const [vy, setVy] = useState<Vy>(() => (new URLSearchParams(window.location.search).has('fraga') ? 'fraga' : 'oversikt'));
  const samtal = useSamtal(a);
  // Svaret kan bli klart medan man läser något annat.
  const senaste = samtal.fragor?.findLast((f) => f.bedomning);

  return (
    <>
      <Block className="!mt-2 !mb-0">
        <Tabs
          value={vy}
          onChange={setVy}
          options={
            [
              ['oversikt', 'Översikt'],
              ['siffror', 'Siffror'],
              ['inuti', a.typ === 'aktie' ? 'Bolaget' : 'Innehåll'],
              ['fraga', 'Fråga'],
            ] as const
          }
        />
      </Block>
      <Block className="!mt-3 !mb-0 space-y-0">
        {vy === 'oversikt' ? (
          <div>
            <Kurvkort analys={a} />
            <button type="button" onClick={() => setVy('fraga')} className="tryck mt-3 block w-full rounded-[22px] text-left">
              <GlassCard accent className="flex items-center gap-3">
                <IconSparkle className={`h-5 w-5 shrink-0 text-[var(--accent)] ${samtal.pagar ? 'animate-pulse' : ''}`} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium text-white">
                    {samtal.pagar ? 'Svaret skrivs…' : senaste ? `Din senaste bedömning: ${BEDOMNING[senaste.bedomning!][0]}` : HUVUDFRAGA}
                  </span>
                  <span className="block text-[13px] leading-snug text-[var(--ink-2)]">
                    {senaste && !samtal.pagar ? `${senaste.skapad.slice(0, 10)}. Läs eller fråga vidare` : 'Fråga om allt som rör pappret'}
                  </span>
                </span>
                <IconArrowRight className="h-5 w-5 shrink-0 text-[var(--ink-3)]" />
              </GlassCard>
            </button>
            <Mitt analys={a} />
            {grupp && <Poang grupp={grupp} />}
            <Om analys={a} />
            {grupp && <Liknande grupp={grupp} />}
          </div>
        ) : vy === 'siffror' ? (
          <Siffror analys={a} grupp={grupp} />
        ) : vy === 'inuti' ? (
          a.typ === 'aktie' ? <Bolaget analys={a} /> : <Innehall analys={a} />
        ) : (
          <Samtal analys={a} samtal={samtal} />
        )}
        {a.saknas.length > 0 && vy !== 'fraga' && (
          <p className="px-1 pt-4 text-[12px] text-[#ff6b4a]">Källan svarade inte om {a.saknas.join(', ')}. Ladda om sidan om en stund.</p>
        )}
      </Block>
    </>
  );
}

/** Vad som redan ägs, direkt och genom fonderna. */
function Mitt({ analys: a }: { analys: Analys }) {
  const { varden, svar, placerat } = usePortfolj();
  const { direkt, fonder } = agande(varden, svar, a);
  if (direkt + fonder < 1) return null;
  const del = (v: number) => `${num((v / placerat) * 100, 1)} % av portföljen`;
  return (
    <>
      <SectionTitle>Du äger redan</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        <StatTile label="Direkt" value={kr(direkt)} hint={del(direkt)} />
        <StatTile label="Genom fonder" value={kr(fonder)} hint={fonder > 0 ? `Minst ${del(fonder)}` : 'Inget i det fonderna visar'} />
      </div>
    </>
  );
}

function Om({ analys: a }: { analys: Analys }) {
  return (
    <>
      {a.handelser.length > 0 && (
        <>
          <SectionTitle>På gång</SectionTitle>
          <GlassCard className="!p-0 overflow-hidden">
            <ul className="divide-y divide-[var(--hair)]">
              {a.handelser.slice(0, 4).map((h) => (
                <li key={h.datum + h.vad}>
                  <Row label={h.vad} value={h.datum} />
                </li>
              ))}
            </ul>
          </GlassCard>
        </>
      )}
      <SectionTitle>Om {a.typ === 'aktie' ? 'bolaget' : 'fonden'}</SectionTitle>
      <GlassCard className="lang space-y-4">
        {a.beskrivning && <Text>{a.beskrivning}</Text>}
        <dl className="space-y-2.5">
          {[...a.fakta, ...(a.isin ? [['ISIN', a.isin]] : [])].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-5 text-[14px]">
              <dt className="shrink-0 text-[var(--ink-2)]">{k}</dt>
              <dd className="tnum min-w-0 text-right text-white">{v}</dd>
            </div>
          ))}
        </dl>
        <a href={avanza({ id: a.id, slag: a.typ })} target="_blank" rel="noopener noreferrer" className="inline-block text-[15px] font-medium text-[var(--accent)]">
          Öppna hos Avanza
        </a>
      </GlassCard>
      <Link
        href={`/kapital?kop=${encodeURIComponent(a.isin ?? a.namn)}`}
        className="inline-block px-1 pt-4 text-[15px] font-medium text-[var(--accent)]"
      >
        Lägg in ett köp i portföljen
      </Link>
    </>
  );
}
