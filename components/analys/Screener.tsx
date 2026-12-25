'use client';

import { Button } from 'konsta/react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Falt, Valj } from '@/components/falt';
import { kurstext } from '@/components/graf/kurstext';
import { papperssida } from '@/components/graf/Papperssok';
import { IconPlus, IconTrash } from '@/components/icons';
import { NYCKELTAL } from '@/components/marknad/nyckeltal';
import { EmptyState, GlassCard, Row, Tabs } from '@/components/ui';
import type { Myntrad } from '@/lib/krypto/mynt';
import { PER_SIDA, type Grans, type Marknadslage, type Sortering } from '@/lib/marknad/lager';
import type { Papper, Slag } from '@/lib/marknad/papper';
import { useStore } from '@/lib/store';
import { tolkaTal } from '@/lib/tal';
import { num, pct } from '@/lib/utils';

interface Urval {
  grupp: string;
  sortering: Sortering;
  /** Gränserna som de skrivs, så att ett halvskrivet tal inte försvinner. */
  granser: { nyckel: string; minst: string; hogst: string }[];
}
const TOMT: Urval = { grupp: '', sortering: 'poang', granser: [] };
const grans = (nyckel: string, minst: string, hogst = '') => ({ nyckel, minst, hogst });

const MALLAR: Record<Slag, [string, Omit<Urval, 'grupp'>][]> = {
  aktie: [
    ['Billiga och lönsamma', { sortering: 'roce', granser: [grans('pe', '1', '15'), grans('roce', '15')] }],
    ['I uppåttrend', { sortering: 'ar1', granser: [grans('ar1', '20'), grans('m1', '0')] }],
    ['Utdelare', { sortering: 'utdelning', granser: [grans('utdelning', '3', '9'), grans('pe', '1', '25')] }],
    ['Mycket blankade', { sortering: 'blankning', granser: [grans('blankning', '3')] }],
  ],
  fond: [
    ['Billiga', { sortering: 'agare', granser: [grans('avgift', '', '0,4')] }],
    ['Bra mot risken', { sortering: 'sharpe', granser: [grans('sharpe', '1'), grans('ar3', '15')] }],
    ['Lugna', { sortering: 'ar3', granser: [grans('svangning', '', '8')] }],
  ],
};
const SORT: Record<Slag, [Sortering, string][]> = {
  aktie: [
    ['poang', 'Högst poäng'], ['m1', 'Bäst senaste månaden'], ['ar1', 'Bäst senaste året'], ['ar3', 'Bäst på tre år'], ['ar5', 'Bäst på fem år'],
    ['pe', 'Lägst P/E'], ['roce', 'Högst avkastning på kapitalet'], ['utdelning', 'Högst utdelning'], ['svangning', 'Svänger minst'],
    ['blankning', 'Mest blankad'], ['borsvarde', 'Störst'], ['agare', 'Flest ägare'],
  ],
  fond: [
    ['poang', 'Högst poäng'], ['m1', 'Bäst senaste månaden'], ['ar1', 'Bäst senaste året'], ['ar3', 'Bäst på tre år'], ['ar5', 'Bäst på fem år'],
    ['avgift', 'Lägst avgift'], ['sharpe', 'Bäst mot risken'], ['svangning', 'Svänger minst'], ['formogenhet', 'Störst'], ['agare', 'Flest ägare'],
  ],
};
/** Det som går att sålla på, i listans egna siffror. */
const SALLBART: Record<Slag, string[]> = {
  aktie: ['pe', 'evebit', 'pb', 'roe', 'roce', 'marginal', 'skuld', 'utdelning', 'm1', 'iar', 'ar1', 'ar3', 'ar5', 'svangning', 'beta', 'blankning', 'borsvarde', 'agare'],
  fond: ['avgift', 'sharpe', 'svangning', 'm1', 'iar', 'ar1', 'ar3', 'ar5', 'ar10', 'formogenhet', 'agare'],
};
const NAMN = new Map<string, [string, (v: number) => string]>([['m1', ['En månad', pct]], ...NYCKELTAL.map(([k, n, v]) => [k, [n, v]] as [string, [string, (v: number) => string]])]);
/** Beloppen ligger i miljoner i listan, och skrivs därför så. */
const ENHET: Record<string, string> = { borsvarde: ' (mkr)', formogenhet: ' (mkr)' };

const tillGranser = (u: Urval): Grans[] => u.granser.map((g) => ({ nyckel: g.nyckel, minst: tolkaTal(g.minst), hogst: tolkaTal(g.hogst) }));

type Vy = Slag | 'krypto';

/** Sålla bland alla fonder, de största aktierna och kryptovalutorna, och öppna det som ser intressant ut. */
export default function Screener() {
  const [vy, setVy] = useState<Vy>('aktie');
  return (
    <div className="space-y-3">
      <Tabs value={vy} onChange={setVy} options={[['aktie', 'Aktier'], ['fond', 'Fonder'], ['krypto', 'Krypto']] as const} />
      {vy === 'krypto' ? <Krypto /> : <Papperslista key={vy} slag={vy} />}
    </div>
  );
}

function Papperslista({ slag }: { slag: Slag }) {
  const { ready, marknad } = useStore();
  const { sok, version, lage: lasLage, pagar } = marknad;
  const [urval, setUrval] = useState<Urval>(TOMT);
  const [lage, setLage] = useState<Marknadslage[] | null>(null);
  const [rader, setRader] = useState<Papper[] | null>(null);
  const [fler, setFler] = useState(false);
  const [laddar, setLaddar] = useState(false);
  const [fel, setFel] = useState<string | null>(null);
  const omgang = useRef(0);

  useEffect(() => {
    if (!ready) return;
    let kvar = true;
    lasLage().then((l) => kvar && setLage(l.filter((x) => x.slag === slag)), (e) => kvar && setFel(e instanceof Error ? e.message : 'Listan gick inte att läsa.'));
    return () => {
      kvar = false;
    };
  }, [ready, lasLage, slag, version]);

  const las = useMemo(
    () => async (fran: number) => {
      const min = ++omgang.current;
      setLaddar(true);
      setFel(null);
      try {
        const nya = await sok({ slag, grupp: urval.grupp, text: '', sortering: urval.sortering, granser: tillGranser(urval) }, fran);
        if (min !== omgang.current) return;
        setRader((innan) => (fran === 0 ? nya : [...(innan ?? []), ...nya]));
        setFler(nya.length === PER_SIDA);
      } catch (e) {
        if (min === omgang.current) setFel(e instanceof Error ? e.message : 'Listan gick inte att läsa.');
      }
      if (min === omgang.current) setLaddar(false);
    },
    [sok, slag, urval],
  );
  useEffect(() => {
    if (!ready) return;
    const id = setTimeout(() => void las(0), 250);
    return () => clearTimeout(id);
  }, [ready, las, version]);

  const andra = (d: Partial<Urval>) => setUrval((u) => ({ ...u, ...d }));
  const andraGrans = (i: number, d: Partial<Urval['granser'][number]>) => andra({ granser: urval.granser.map((g, j) => (j === i ? { ...g, ...d } : g)) });
  const kvar = SALLBART[slag].filter((k) => !urval.granser.some((g) => g.nyckel === k));
  const visas = [...new Set([urval.sortering, ...urval.granser.map((g) => g.nyckel), 'ar1', slag === 'fond' ? 'avgift' : 'pe'])].filter((k) => k !== 'poang');

  if (lage?.length === 0) {
    return <EmptyState title={pagar ? 'Läser in listorna…' : 'Inget inläst än'} body="Listorna läses in en gång om dagen när appen är öppen. Du kan också öppna Köptips, så hämtas de direkt." />;
  }
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {MALLAR[slag].map(([namn, m]) => (
          <button key={namn} type="button" onClick={() => setUrval({ ...m, grupp: urval.grupp })} className="tryck rounded-full border border-[var(--hair)] px-3.5 py-2 text-[13px] text-white">
            {namn}
          </button>
        ))}
        {(urval.granser.length > 0 || urval.sortering !== 'poang' || urval.grupp) && (
          <button type="button" onClick={() => setUrval(TOMT)} className="tryck rounded-full px-3 py-2 text-[13px] text-[var(--ink-2)]">
            Nollställ
          </button>
        )}
      </div>
      <GlassCard className="lang space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Valj
            label={slag === 'fond' ? 'Fondslag' : 'Sektor'}
            value={urval.grupp}
            onChange={(grupp) => andra({ grupp })}
            options={[['', 'Alla'], ...(lage ?? []).map((g): [string, string] => [g.grupp, `${g.grupp} (${g.antal})`])]}
          />
          <Valj label="Ordning" value={urval.sortering} onChange={(v) => andra({ sortering: v as Sortering })} options={SORT[slag]} />
        </div>
        {urval.granser.map((g, i) => {
          const namn = `${NAMN.get(g.nyckel)?.[0]}${ENHET[g.nyckel] ?? ''}`;
          return (
            <div key={g.nyckel} role="group" aria-label={namn} className="grid grid-cols-[1fr_1fr_44px] items-end gap-2">
              <Falt label={`${namn}, minst`} numerisk value={g.minst} onChange={(minst) => andraGrans(i, { minst })} />
              <Falt label="Högst" numerisk value={g.hogst} onChange={(hogst) => andraGrans(i, { hogst })} />
              <button
                type="button"
                aria-label={`Ta bort gränsen för ${namn}`}
                onClick={() => andra({ granser: urval.granser.filter((_, j) => j !== i) })}
                className="tryck flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-2)]"
              >
                <IconTrash className="h-5 w-5" />
              </button>
            </div>
          );
        })}
        <Valj
          label="Lägg till en gräns"
          value=""
          onChange={(nyckel) => nyckel && andra({ granser: [...urval.granser, grans(nyckel, '')] })}
          options={[['', 'Välj ett nyckeltal'], ...kvar.map((k): [string, string] => [k, NAMN.get(k)![0]])]}
        />
      </GlassCard>
      {fel && <p role="alert" className="px-1 text-[14px] text-[#ff6b4a]">{fel}</p>}
      {rader?.length === 0 ? (
        <EmptyState title="Inget klarar gränserna" body="Släpp på en av dem. Ett papper som saknar siffran faller också bort." />
      ) : (
        rader && (
          <GlassCard className="!p-0 overflow-hidden">
            <ul className="divide-y divide-[var(--hair)]" aria-busy={laddar} aria-label="Träffar">
              {rader.map((p) => (
                <li key={p.id}>
                  <Link href={papperssida({ typ: p.slag, id: p.id })} className="tryck block">
                    <Row
                      label={p.namn}
                      sub={[p.grupp, ...visas.flatMap((k) => (p.tal[k] === undefined || k === urval.sortering ? [] : [`${kort(k)} ${NAMN.get(k)![1](p.tal[k])}`]))].join(' · ')}
                      value={
                        urval.sortering === 'poang'
                          ? p.poang === null ? <span className="text-[13px] text-[var(--ink-3)]">ingen poäng</span> : <span className="text-[17px] font-semibold text-[var(--accent)]">{p.poang}</span>
                          : p.tal[urval.sortering] === undefined ? '' : NAMN.get(urval.sortering)![1](p.tal[urval.sortering])
                      }
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </GlassCard>
        )
      )}
      {fler && (
        <Button rounded outline disabled={laddar} onClick={() => void las(rader!.length)}>
          <IconPlus className="mr-2 h-4 w-4" />
          Visa fler
        </Button>
      )}
    </>
  );
}

const kort = (k: string) => NAMN.get(k)![0].replace(/^[A-ZÅÄÖ](?=[a-zåäö])/, (c) => c.toLowerCase());

const KRYPTOSORT: [keyof Pick<Myntrad, 'omsatt' | 'd1' | 'v1' | 'm1' | 'ar1'>, string][] = [
  ['omsatt', 'Mest omsatt'],
  ['d1', 'Bäst senaste dygnet'],
  ['v1', 'Bäst senaste veckan'],
  ['m1', 'Bäst senaste månaden'],
  ['ar1', 'Bäst senaste året'],
];

function Krypto() {
  const [mynt, setMynt] = useState<Myntrad[] | null>(null);
  const [fel, setFel] = useState<string | null>(null);
  const [forsok, setForsok] = useState(0);
  const [ordning, setOrdning] = useState<(typeof KRYPTOSORT)[number][0]>('omsatt');
  useEffect(() => {
    let kvar = true;
    setFel(null);
    fetch('/api/krypto')
      .then(async (r) => {
        const s = await r.json();
        if (kvar) r.ok ? setMynt(s.mynt) : setFel(s.message);
      })
      .catch(() => kvar && setFel('Kryptokurserna gick inte att hämta. Kontrollera anslutningen.'));
    return () => {
      kvar = false;
    };
  }, [forsok]);
  if (fel) {
    return (
      <GlassCard className="space-y-3">
        <p role="alert" className="text-[14px] text-white/75">{fel}</p>
        <Button rounded outline onClick={() => setForsok((n) => n + 1)}>Försök igen</Button>
      </GlassCard>
    );
  }
  if (!mynt) return <p role="status" className="px-1 py-4 text-[14px] text-[var(--ink-2)]">Hämtar kurserna…</p>;
  const visa = (v: number | null) => (v === null ? 'saknas' : pct(v, 1));
  return (
    <>
      <GlassCard>
        <Valj label="Ordning" value={ordning} onChange={(v) => setOrdning(v as typeof ordning)} options={KRYPTOSORT} />
      </GlassCard>
      <GlassCard className="!p-0 overflow-hidden">
        <ul className="divide-y divide-[var(--hair)]" aria-label="Träffar">
          {[...mynt].sort((a, b) => (b[ordning] ?? -Infinity) - (a[ordning] ?? -Infinity)).map((m) => (
            <li key={m.id}>
              <Link href={papperssida({ typ: 'krypto', id: m.id })} className="tryck block">
                <Row
                  label={`${m.namn} (${m.id})`}
                  sub={`dygnet ${visa(m.d1)} · veckan ${visa(m.v1)} · månaden ${visa(m.m1)} · året ${visa(m.ar1)}`}
                  value={
                    <span className="block text-right">
                      {kurstext(m.kurs)} USD
                      {ordning === 'omsatt' && <span className="block text-[12px] font-normal text-[var(--ink-3)]">{num(m.omsatt)} mn omsatt</span>}
                    </span>
                  }
                />
              </Link>
            </li>
          ))}
        </ul>
      </GlassCard>
      <p className="px-1 text-[12px] text-[var(--ink-3)]">Stängningen {mynt[0].dag} i UTC, från Binance Vision (CC BY-NC-SA 4.0) mot USDT.</p>
    </>
  );
}
