'use client';

import { Button } from 'konsta/react';
import { useMemo, useState } from 'react';
import { GlassCard, SectionTitle, Tabs } from '@/components/ui';
import { FONSTER, prova, soka, type Fonstertyp, type Matt, type Sokning } from '@/lib/teknik/provning';
import type { Ljus } from '@/lib/teknik/verktyg';
import { num, pct } from '@/lib/utils';
import type { Markering } from './Graf';
import { Tal } from './Verktygspanel';

/** Med färre affärer än så avgör en enda lyckträff hela utfallet. */
const MINST = 10;
const battre = (m: Matt) => m.regel - m.behall;
const enheter = (v: number) => `${v > 0 ? '+' : ''}${num(v, 0)}`;
const datum = (t: number) => new Date(t).toLocaleDateString('sv-SE', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/**
 * Provar alla par av köp- och säljfönster. Det bästa väljs på den första delen av tiden
 * och mäts på den andra, för det är där det visar sig om det var skicklighet eller tur.
 */
export default function Fonstertest({ ljus, avgift: forval, onMarkera }: { ljus: Ljus[]; avgift: number; onMarkera: (m: Markering[]) => void }) {
  const [typ, setTyp] = useState<Fonstertyp>('utbrott');
  const [avgift, setAvgift] = useState(forval);
  const [stopp, setStopp] = useState(0);
  const [svar, setSvar] = useState<{ s: Sokning | null; typ: Fonstertyp } | null>(null);
  const [raknar, setRaknar] = useState(false);
  const [del, setDel] = useState<'val' | 'prov'>('val');
  const [vald, setVald] = useState<{ k: number; s: number } | null>(null);

  const andra = <T,>(f: (v: T) => void) => (v: T) => {
    f(v);
    setSvar(null);
    setVald(null);
    onMarkera([]);
  };
  const visa = (t: Fonstertyp, k: number, s: number) => {
    setVald({ k, s });
    const u = prova(ljus, { ...FONSTER[t].regel(k, s), stopp: stopp || null }, avgift / 100);
    onMarkera(u.lista.flatMap((a) => [{ i: a.in, kop: true }, ...(a.ut === null ? [] : [{ i: a.ut, kop: false }])]).sort((a, b) => a.i - b.i));
  };
  const kor = () => {
    setRaknar(true);
    // Texten på knappen ska hinna bytas innan räkningen tar tråden.
    setTimeout(() => {
      const s = soka(ljus, typ, avgift / 100, stopp || null);
      setSvar({ s, typ });
      if (s?.bast) visa(typ, s.bast.k, s.bast.s);
      setRaknar(false);
    }, 30);
  };

  const s = svar?.s;
  const langder = useMemo(() => [...new Set(s?.rutor.map((r) => r.k))], [s]);
  const storst = Math.max(1, ...(s?.rutor.map((r) => Math.abs(battre(r[del]))) ?? []));
  const visas = s?.rutor.find((r) => r.k === vald?.k && r.s === vald?.s);

  return (
    <>
      <SectionTitle>Köp- och säljfönster</SectionTitle>
      <GlassCard className="lang space-y-4">
        <Tabs value={typ} onChange={andra(setTyp)} options={(Object.keys(FONSTER) as Fonstertyp[]).map((t) => [t, FONSTER[t].namn] as const)} />
        <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">{FONSTER[typ].om} Alla par av K och S provas, från 5 till 200 staplar.</p>
        <div className="grid grid-cols-2 gap-3">
          <Tal label="Avgift per affär, %" varde={avgift} minst={0} hogst={5} onVarde={andra(setAvgift)} />
          <Tal label="Stopp, %, 0 är av" varde={stopp} minst={0} hogst={90} onVarde={andra(setStopp)} />
        </div>
        <Button rounded className="btn-tron" disabled={raknar} onClick={kor}>
          {raknar ? 'Räknar…' : 'Prova alla fönster'}
        </Button>

        {svar && !s && <p className="text-[14px] text-[var(--ink-2)]">Historiken är för kort. Välj en finare upplösning eller ett papper som funnits längre.</p>}
        {s && !s.bast && <p className="text-[14px] text-[var(--ink-2)]">Ingen av reglerna gav en enda affär i urvalet.</p>}
        {s?.bast && (
          <>
            <div className="space-y-2 text-[15px] leading-relaxed text-[var(--ink-2)]">
              <p className="text-[17px] font-semibold text-white">
                {s.bast.prov.affarer < MINST
                  ? `Bara ${s.bast.prov.affarer} ${s.bast.prov.affarer === 1 ? 'affär' : 'affärer'} i provet. Det räcker inte för att säga något`
                  : battre(s.bast.prov) > 0
                    ? 'Det bästa fönstret höll även i provet'
                    : 'Det bästa fönstret höll inte i provet'}
              </p>
              <p className="tnum">
                Fram till {datum(ljus[s.delning].t)} var K {s.bast.k} och S {s.bast.s} bäst av {s.rutor.length}: {pct(s.bast.val.regel, 0)} mot {pct(s.bast.val.behall, 0)} för att bara äga pappret. Därefter gav samma regel {pct(s.bast.prov.regel, 0)} mot {pct(s.bast.prov.behall, 0)}, plats {s.platsIProvet} av {s.rutor.length}.
              </p>
              <p className="text-[13px] text-[var(--ink-3)]">
                Med {s.rutor.length} försök blir något alltid bäst av en slump. {battre(s.bast.prov) > 0 ? 'Ett prov på ett enda papper är inget bevis.' : 'Det är därför provet finns.'}
              </p>
            </div>
            <Tabs value={del} onChange={setDel} options={[['val', 'Urvalet'], ['prov', 'Provet']] as const} />
            <div className="tnum text-[11px]" role="table" aria-label={`Procentenheter bättre eller sämre än att äga pappret, ${del === 'val' ? 'urvalet' : 'provet'}`}>
              <p className="pb-2 text-[12px] text-[var(--ink-3)]">Procentenheter mot att bara äga pappret. K nedåt, S åt höger. Tryck på en ruta för att se affärerna i grafen.</p>
              <div className="grid gap-0.5" style={{ gridTemplateColumns: `28px repeat(${langder.length}, minmax(0, 1fr))` }}>
                <div role="row" className="contents">
                  <span role="columnheader" aria-label="K och S" />
                  {langder.map((n) => (
                    <span key={n} role="columnheader" className="py-1 text-center text-[var(--ink-2)]">{n}</span>
                  ))}
                </div>
                {langder.map((k) => (
                  <div role="row" key={k} className="contents">
                    <span role="rowheader" className="self-center text-[var(--ink-2)]">{k}</span>
                    {s.rutor.filter((r) => r.k === k).map((r) => {
                      const v = battre(r[del]);
                      const styrka = 0.1 + 0.6 * Math.sqrt(Math.abs(v) / storst);
                      const aktiv = vald?.k === r.k && vald.s === r.s;
                      return (
                        <span role="cell" key={r.s}>
                          <button
                            type="button"
                            onClick={() => visa(typ, r.k, r.s)}
                            aria-pressed={aktiv}
                            aria-label={`K ${r.k}, S ${r.s}: ${enheter(v)}`}
                            className="h-9 w-full rounded text-white"
                            style={{
                              background: r[del].affarer === 0 ? 'rgba(255,255,255,0.05)' : v >= 0 ? `rgb(10 166 196 / ${styrka})` : `rgb(255 107 74 / ${styrka})`,
                              outline: aktiv ? '2px solid white' : undefined,
                              outlineOffset: -2,
                            }}
                          >
                            {r[del].affarer === 0 ? '' : Math.abs(v) >= 1000 ? `${v > 0 ? '+' : ''}${num(v / 1000, 0)}t` : enheter(v)}
                          </button>
                        </span>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
            {visas && (
              <dl className="tnum space-y-2 text-[14px]">
                {(
                  [
                    ['', 'Urvalet', 'Provet'],
                    ['Regeln', pct(visas.val.regel, 0), pct(visas.prov.regel, 0)],
                    ['Äga hela tiden', pct(visas.val.behall, 0), pct(visas.prov.behall, 0)],
                    ['Största fall, regeln', pct(visas.val.fall, 0), pct(visas.prov.fall, 0)],
                    ['Största fall, äga', pct(visas.val.behallFall, 0), pct(visas.prov.behallFall, 0)],
                    ['Affärer med vinst', `${visas.val.traffar} av ${visas.val.affarer}`, `${visas.prov.traffar} av ${visas.prov.affarer}`],
                    ['Tid med pengarna inne', `${num(visas.val.inne * 100)} %`, `${num(visas.prov.inne * 100)} %`],
                  ] as const
                ).map(([namn, a, b], i) => (
                  <div key={i} className="grid grid-cols-[1.5fr_1fr_1fr] gap-2">
                    <dt className="text-[var(--ink-2)]">{namn || `K ${visas.k}, S ${visas.s}`}</dt>
                    <dd className={`text-right ${i === 0 ? 'text-[var(--ink-3)]' : 'text-white'}`}>{a}</dd>
                    <dd className={`text-right ${i === 0 ? 'text-[var(--ink-3)]' : 'text-white'}`}>{b}</dd>
                  </div>
                ))}
              </dl>
            )}
          </>
        )}
      </GlassCard>
    </>
  );
}
