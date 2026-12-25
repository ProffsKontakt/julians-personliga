'use client';

import { Block, Button } from 'konsta/react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Falt } from '@/components/falt';
import Fonstertest from '@/components/graf/Fonstertest';
import type { Markering, Slag, Valt } from '@/components/graf/Graf';
import { TYPNAMN, usePapperssok, type Traff } from '@/components/graf/Papperssok';
import { RITNAMN, type Ritning, type Ritsort } from '@/components/graf/ritning';
import Verktygspanel from '@/components/graf/Verktygspanel';
import Shell from '@/components/Shell';
import Sidopanel from '@/components/Sidopanel';
import { GlassCard, Row } from '@/components/ui';
import { UPPLOSNINGAR, type Graf as Grafdata, type Graftyp, type Upplosning } from '@/lib/teknik/ljus';
import { verktyget } from '@/lib/teknik/verktyg';

const Graf = dynamic(() => import('@/components/graf/Graf'), { ssr: false });

const UPPLOSNING: Record<Upplosning, string> = { '10m': '10 min', timme: 'Timme', dag: 'Dag', vecka: 'Vecka', manad: 'Månad' };
const SLAG: [Slag, string][] = [['ljus', 'Ljus'], ['heikin', 'Heikin'], ['linje', 'Linje'], ['yta', 'Yta']];
/** Courtage och växling, eller börsens avgift. Ett rimligt förval som går att ändra. */
const AVGIFT = (typ: Graftyp, valuta: string) => (typ === 'fond' ? 0 : typ === 'krypto' ? 0.6 : valuta === 'SEK' ? 0.25 : 0.5);

interface Vy {
  slag: Slag;
  log: boolean;
  valda: Valt[];
}
const VY = 'jarvis.graf';
const RITAT = (typ: string, id: string) => `jarvis.graf.ritat.${typ}.${id}`;
/** Ett vyval, inte data. Trasigt eller avstängt minne ger förvalet. */
function minns<T>(nyckel: string, forval: T): T {
  try {
    return { ...forval, ...JSON.parse(localStorage.getItem(nyckel) ?? '{}') };
  } catch {
    return forval;
  }
}
function spara(nyckel: string, v: unknown) {
  try {
    localStorage.setItem(nyckel, JSON.stringify(v));
  } catch {
    // Utan plats gäller valet bara tills sidan stängs.
  }
}

async function las(typ: string, id: string, u: Upplosning): Promise<Grafdata> {
  const res = await fetch(`/api/graf/${typ}/${id}?u=${u}`);
  const s = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(s.message ?? 'Kurserna gick inte att hämta.');
  return s;
}

export default function GrafPage() {
  const { typ, id } = useParams<{ typ: Graftyp; id: string }>();
  const [u, setU] = useState<Upplosning>('dag');
  const [data, setData] = useState<{ g: Grafdata; u: Upplosning } | null>(null);
  const [fel, setFel] = useState<string | null>(null);
  const [forsok, setForsok] = useState(0);

  useEffect(() => {
    let kvar = true;
    setFel(null);
    las(typ, id, u).then(
      (g) => kvar && setData({ g, u }),
      (e) => kvar && setFel(e instanceof Error ? e.message : 'Kurserna gick inte att hämta.'),
    );
    return () => {
      kvar = false;
    };
  }, [typ, id, u, forsok]);

  const tillbaka = typ === 'krypto' ? '/kapital/analys' : `/kapital/analys/${typ}/${id}`;
  return (
    <Shell title={data?.g.namn ?? 'Graf'} subtitle={data ? [TYPNAMN[typ], data.g.valuta].filter(Boolean).join(' · ') : fel ? undefined : 'Läser…'}>
      <Block className="!mt-3 !mb-0 space-y-3">
        <Link href={tillbaka} prefetch className="inline-block py-1 text-[14px] font-medium text-[var(--accent)]">
          {typ === 'krypto' ? 'Till Analysera' : 'Till analysen'}
        </Link>
        <div className="flex gap-1" role="group" aria-label="Upplösning">
          {(UPPLOSNINGAR[typ] ?? []).map((x) => (
            <Val key={x} vald={x === u} onClick={() => setU(x)}>{UPPLOSNING[x]}</Val>
          ))}
        </div>
        {fel && (
          <GlassCard className="space-y-3">
            <p role="alert" className="text-[14px] leading-relaxed text-white/75">{fel}</p>
            <Button rounded outline onClick={() => setForsok((n) => n + 1)}>Försök igen</Button>
          </GlassCard>
        )}
        {data && data.g.ljus.length < 2 && <GlassCard><p className="text-[14px] text-white/75">Källan har inga kurser i den här upplösningen.</p></GlassCard>}
      </Block>
      {data && data.g.ljus.length > 1 && <Yta typ={typ} id={id} g={data.g} u={data.u} laddar={data.u !== u && !fel} />}
    </Shell>
  );
}

function Val({ vald, onClick, children }: { vald: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={vald}
      onClick={onClick}
      className="tryck flex-1 rounded-full border px-2 py-2 text-[13px] font-medium whitespace-nowrap"
      style={{ color: vald ? 'var(--accent)' : 'var(--ink-2)', borderColor: vald ? 'var(--accent)' : 'var(--hair)' }}
    >
      {children}
    </button>
  );
}

/** Ritas först när kurserna kommit, så minnet i telefonen går att läsa redan från början. */
function Yta({ typ, id, g, u, laddar }: { typ: Graftyp; id: string; g: Grafdata; u: Upplosning; laddar: boolean }) {
  const [vy, setVy] = useState<Vy>(() => minns<Vy>(VY, { slag: 'ljus', log: false, valda: [{ id: 'sma', p: { n: 50 } }, { id: 'volym', p: {} }] }));
  const [ritat, setRitat] = useState(() => minns<{ alla: Ritning[] }>(RITAT(typ, id), { alla: [] }));
  const [ritar, setRitar] = useState<Ritsort | null>(null);
  const [panel, setPanel] = useState<'verktyg' | 'jamfor' | null>(null);
  const [motval, setMotval] = useState<Traff | null>(null);
  const [mot, setMot] = useState<{ g: Grafdata; u: Upplosning; id: string } | null>(null);
  const [motfel, setMotfel] = useState<string | null>(null);
  const [markeringar, setMarkeringar] = useState<Markering[]>([]);

  useEffect(() => spara(VY, vy), [vy]);
  useEffect(() => spara(RITAT(typ, id), ritat), [typ, id, ritat]);
  // Pilarna pekar på staplar i en viss upplösning.
  useEffect(() => setMarkeringar([]), [g]);
  useEffect(() => {
    setMot(null);
    setMotfel(null);
    if (!motval) return;
    let kvar = true;
    if (!UPPLOSNINGAR[motval.typ].includes(u)) return setMotfel(`${motval.titel} finns inte i den här upplösningen.`);
    las(motval.typ, motval.id, u).then(
      (x) => kvar && setMot({ g: x, u, id: motval.id }),
      () => kvar && setMotfel(`Kurserna för ${motval.titel} gick inte att hämta.`),
    );
    return () => {
      kvar = false;
    };
  }, [motval, u]);

  const valda = useMemo(() => vy.valda.filter((v) => verktyget(v.id)), [vy.valda]);
  const jamfor = useMemo(() => (mot && mot.u === u && mot.id === motval?.id ? { namn: mot.g.namn, ljus: mot.g.ljus } : null), [mot, motval, u]);
  const klar = useCallback((r: Ritning) => {
    setRitat((v) => ({ alla: [...v.alla, r] }));
    setRitar(null);
  }, []);

  return (
    <>
      <Block className="!mt-3 !mb-0 space-y-3" aria-busy={laddar}>
        <div className="flex gap-1">
          <select
            aria-label="Utseende"
            value={vy.slag}
            onChange={(e) => setVy((x) => ({ ...x, slag: e.target.value as Slag }))}
            // 16 px, annars zoomar iPhone in sidan när listan öppnas.
            className="min-w-0 flex-[1.4] rounded-full border border-[var(--hair)] bg-transparent px-2.5 text-[16px] text-[var(--ink-2)] sm:text-[13px]"
          >
            {SLAG.map(([v, t]) => (
              <option key={v} value={v} className="bg-[#151a21]">{t}</option>
            ))}
          </select>
          <Val vald={valda.length > 0} onClick={() => setPanel('verktyg')}>Verktyg{valda.length ? ` (${valda.length})` : ''}</Val>
          <Val vald={motval !== null} onClick={() => setPanel('jamfor')}>Jämför</Val>
          <Val vald={vy.log} onClick={() => setVy((x) => ({ ...x, log: !x.log }))}>Log</Val>
        </div>
        <GlassCard accent className={`lang !px-2 !pt-3 !pb-2 transition-opacity ${laddar ? 'opacity-50' : ''}`}>
          <Graf
            ljus={g.ljus}
            namn={g.namn}
            slag={vy.slag}
            log={vy.log}
            upplosning={u}
            valda={valda}
            mot={jamfor}
            ritningar={ritat.alla}
            ritar={ritar}
            onRitat={klar}
            markeringar={markeringar}
          />
        </GlassCard>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Rita">
          {(Object.keys(RITNAMN) as Ritsort[]).map((s) => (
            <Val key={s} vald={ritar === s} onClick={() => setRitar((x) => (x === s ? null : s))}>{RITNAMN[s]}</Val>
          ))}
          {ritat.alla.length > 0 && (
            <>
              <Val vald={false} onClick={() => setRitat((v) => ({ alla: v.alla.slice(0, -1) }))}>Ångra streck</Val>
              <Val vald={false} onClick={() => setRitat({ alla: [] })}>Rensa</Val>
            </>
          )}
        </div>
        {ritar && (
          <p role="status" className="px-1 text-[13px] text-[var(--accent)]">
            {motval ? 'Ta bort jämförelsen för att rita.' : ritar === 'niva' ? 'Tryck i grafen där nivån ska ligga.' : 'Tryck i grafen på första punkten och sedan på den andra.'}
          </p>
        )}
        {motfel && <p role="alert" className="px-1 text-[13px] text-[#ff6b4a]">{motfel}</p>}
        <p className="px-1 text-[12px] leading-relaxed text-[var(--ink-3)]">
          {typ === 'fond' ? 'Fonden visas som index, 100 vid grafens början. ' : ''}
          {typ === 'krypto' ? 'Kurser från Binance Vision (CC BY-NC-SA 4.0) mot USDT, i UTC. Den pågående dagen saknas. ' : `Kurser från ${g.kalla}, utan utdelningar. `}
          {jamfor ? 'Utvecklingen räknas från det som syns i grafen, i varsin valuta, och verktygen på kursen är dolda så länge. ' : ''}
          Grafen: TradingView Lightweight Charts™, Copyright (c) 2025 TradingView, Inc.{' '}
          <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer" className="underline">www.tradingview.com</a>
        </p>
      </Block>
      <Block className="!mt-0 !mb-0 space-y-0">
        <Fonstertest key={u} ljus={g.ljus} avgift={AVGIFT(typ, g.valuta)} klasser={typ === 'aktie' && g.valuta === 'SEK'} onMarkera={setMarkeringar} />
      </Block>
      <Verktygspanel opened={panel === 'verktyg'} onClose={() => setPanel(null)} valda={valda} onValda={(v) => setVy((x) => ({ ...x, valda: v }))} ljus={g.ljus} />
      <Jamforpanel
        opened={panel === 'jamfor'}
        onClose={() => setPanel(null)}
        vald={motval}
        onVald={(t) => {
          setMotval(t);
          setPanel(null);
        }}
      />
    </>
  );
}

const FORSLAG: Traff[] = [
  { typ: 'aktie', id: '19002', titel: 'OMXS30', valuta: 'SEK' },
  { typ: 'aktie', id: '2115335', titel: 'USA, 500 stora', valuta: 'USD' },
  { typ: 'krypto', id: 'BTC', titel: 'Bitcoin (BTC)', valuta: 'USD' },
];

function Jamforpanel({ opened, onClose, vald, onVald }: { opened: boolean; onClose: () => void; vald: Traff | null; onVald: (t: Traff | null) => void }) {
  const [text, setText] = useState('');
  const { traffar, fel } = usePapperssok(text);
  return (
    <Sidopanel opened={opened} onClose={onClose} etikett="Jämför" rubrik={<h2 className="text-[20px] font-semibold text-white">Jämför med</h2>}>
      <div className="space-y-3 pt-3">
        <Falt label="Sök" value={text} onChange={setText} placeholder="Bitcoin, Investor eller en fond" />
        {fel && <p role="alert" className="text-[14px] text-[#ff6b4a]">{fel}</p>}
        {vald && (
          <button type="button" onClick={() => onVald(null)} className="py-2 text-[15px] font-medium text-[var(--accent)]">
            Sluta jämföra med {vald.titel}
          </button>
        )}
        <ul className="-mx-4 divide-y divide-[var(--hair)]">
          {(traffar ?? FORSLAG).map((t) => (
            <li key={t.typ + t.id}>
              <Row onClick={() => onVald(t)} label={t.titel} sub={TYPNAMN[t.typ]} value={<span className="text-[13px] text-[var(--ink-3)]">{t.valuta}</span>} />
            </li>
          ))}
        </ul>
        {traffar?.length === 0 && <p className="text-[14px] text-[var(--ink-2)]">Inget hittat. Prova ett kortare ord.</p>}
      </div>
    </Sidopanel>
  );
}
