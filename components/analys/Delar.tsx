'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { BarList, ColumnChart } from '@/components/charts';
import { NYCKELTAL } from '@/components/marknad/nyckeltal';
import { Text } from '@/components/marknad/Omvarldsvy';
import { GlassCard, Row, SectionTitle } from '@/components/ui';
import type { Grupp } from '@/lib/analys/grupp';
import type { Analys, Andel, Rapport } from '@/lib/analys/tolka';
import { allaTal } from '@/lib/analys/underlag';
import { DELNAMN, VIKTER } from '@/lib/marknad/papper';
import { num, pct } from '@/lib/utils';

const sida = (typ: string, id: string) => `/kapital/analys/${typ}/${id}`;
const miljoner = (v: number, valuta: string) => `${num(v / 1e6, v < 1e7 ? 1 : 0)} ${valuta === 'SEK' ? 'mkr' : `milj ${valuta}`}`;

/** Siffrorna, var och en bredvid mitten av gruppen. */
export function Siffror({ analys: a, grupp: g }: { analys: Analys; grupp: Grupp | null }) {
  const tal = allaTal(a, g);
  const rader = NYCKELTAL.filter(([k]) => tal[k] !== undefined);
  const arsvis = utdelningPerAr(a);
  return (
    <>
      <SectionTitle>Siffrorna{g ? ' mot gruppen' : ''}</SectionTitle>
      {rader.length === 0 ? (
        <GlassCard>
          <Text>Källan har inga nyckeltal för det här pappret.</Text>
        </GlassCard>
      ) : (
        <GlassCard className="lang !p-0 overflow-hidden">
          <table className="tnum w-full text-[14px]">
            {g && (
              <thead>
                <tr className="micro">
                  <th className="px-4 py-3 text-left font-[inherit]" />
                  <th className="px-2 py-3 text-right font-[inherit]">Här</th>
                  <th className="py-3 pr-4 pl-2 text-right font-[inherit]">Mitten</th>
                </tr>
              </thead>
            )}
            <tbody className="divide-y divide-[var(--hair)]">
              {rader.map(([k, namn, visa]) => (
                <tr key={k}>
                  <th scope="row" className="px-4 py-2.5 text-left font-normal text-[var(--ink-2)]">{namn}</th>
                  <td className="px-2 py-2.5 text-right font-medium whitespace-nowrap text-white">{visa(tal[k])}</td>
                  {g && (
                    <td className="py-2.5 pr-4 pl-2 text-right whitespace-nowrap text-[var(--ink-3)]">
                      {g.median[k] === undefined || k === 'agare' ? '' : visa(g.median[k])}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </GlassCard>
      )}
      <p className="px-1 pt-3 text-[12px] leading-relaxed text-[var(--ink-3)]">
        {!g
          ? 'Pappret finns inte i listan över fonder och större bolag, så det finns inget att jämföra med.'
          : g.slag === 'fond'
            ? `Mitten är medianen av ${g.antal} fonder i ${g.namn}.`
            : `Mitten är medianen av ${g.antal} bolag i ${g.namn}. Bolag med förlust räknas inte i P/E.`}
        {a.typ !== 'fond' && ' Utvecklingen är utan utdelningar.'}
      </p>

      {arsvis.length > 1 && (
        <>
          <SectionTitle>Utdelning per år</SectionTitle>
          <GlassCard>
            <ColumnChart data={arsvis} format={(v) => `${num(v, 2)} ${a.utdelningar[0].valuta}`} />
          </GlassCard>
          <p className="px-1 pt-3 text-[12px] text-[var(--ink-3)]">Per aktie. Årets siffra är hittills.</p>
        </>
      )}
    </>
  );
}

/** Det äldsta året kan vara avhugget i källan, och visas därför inte. */
function utdelningPerAr(a: Analys): { label: string; value: number }[] {
  if (a.utdelningar.length === 0) return [];
  const valuta = a.utdelningar[0].valuta;
  const per = new Map<string, number>();
  for (const u of a.utdelningar) if (u.valuta === valuta) per.set(u.datum.slice(0, 4), (per.get(u.datum.slice(0, 4)) ?? 0) + u.belopp);
  const ar = [...per].sort(([x], [y]) => x.localeCompare(y)).map(([label, value]) => ({ label, value }));
  return ar.length > 2 ? ar.slice(1) : ar;
}

export function Poang({ grupp: g }: { grupp: Grupp }) {
  if (g.poang === null) return null;
  return (
    <>
      <SectionTitle>{g.poang} av 100 poäng</SectionTitle>
      <GlassCard className="space-y-4">
        <BarList
          max={100}
          data={Object.keys(VIKTER[g.slag]).map((d) => ({ label: DELNAMN[d], value: g.delar[d], meta: `väger ${VIKTER[g.slag][d]} %` }))}
        />
        <p className="text-[13px] leading-relaxed text-[var(--ink-3)]">
          Platsen bland {g.antal} i {g.namn}. 100 är bäst. Poängen sållar, den säger inte vad kursen gör härnäst.
        </p>
      </GlassCard>
    </>
  );
}

export function Liknande({ grupp: g }: { grupp: Grupp }) {
  if (g.toppen.length === 0) return null;
  return (
    <>
      <SectionTitle>Högst poäng i {g.namn}</SectionTitle>
      <GlassCard className="!p-0 overflow-hidden">
        <ul className="divide-y divide-[var(--hair)]">
          {g.toppen.map((p) => (
            <li key={p.id}>
              <Link href={sida(g.slag, p.id)} className="tryck block">
                <Row label={p.namn} sub={p.avgift === undefined ? undefined : `avgift ${num(p.avgift, 2)} %`} value={p.poang} />
              </Link>
            </li>
          ))}
        </ul>
      </GlassCard>
    </>
  );
}

/** Det som hänt i bolaget: rapporter, insyn, nyheter och ägare. */
export function Bolaget({ analys: a }: { analys: Analys }) {
  const insyn = a.insyn;
  return (
    <>
      <SectionTitle>Rapporterna</SectionTitle>
      {a.rapporter.length === 0 ? (
        <GlassCard>
          <Text>Källan sammanfattar inte det här bolagets rapporter. Fråga om dem i stället, så söks de upp.</Text>
        </GlassCard>
      ) : (
        <Fler rader={a.rapporter} antal={2} rita={(r) => <Rapportkort key={r.period} rapport={r} />} />
      )}

      {insyn && (
        <>
          <SectionTitle>Ledningens egna affärer, ett år</SectionTitle>
          <GlassCard className="lang !p-0 overflow-hidden">
            {insyn.affarer.length === 0 ? (
              <p className="p-4 text-[14px] text-white/75">Ingen i ledningen har köpt eller sålt på börsen.</p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 border-b border-[var(--hair)] p-4">
                  <Tal namn="Köpt för" varde={insyn.kop ? miljoner(insyn.kop, insyn.valuta) : 'Inget'} />
                  <Tal namn="Sålt för" varde={insyn.salj ? miljoner(insyn.salj, insyn.valuta) : 'Inget'} />
                </div>
                <ul className="divide-y divide-[var(--hair)]">
                  {perPerson(insyn.affarer).slice(0, 8).map((x) => (
                    <li key={x.vem + x.typ}>
                      <Row
                        label={x.vem}
                        sub={[x.roll, x.antal > 1 ? `${x.antal} affärer, senast ${x.datum}` : x.datum].filter(Boolean).join(' · ')}
                        value={`${x.typ === 'kop' ? 'Köpt' : 'Sålt'} ${miljoner(x.varde, insyn.valuta)}`}
                      />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </GlassCard>
          <p className="px-1 pt-3 text-[12px] leading-relaxed text-[var(--ink-3)]">
            Köp säger mer än försäljningar. Den som säljer kan behöva pengarna till något annat.
          </p>
        </>
      )}

      {a.nyheter.length > 0 && (
        <>
          <SectionTitle>Nyheter</SectionTitle>
          <GlassCard className="lang !p-0 overflow-hidden">
            <ul className="divide-y divide-[var(--hair)]">
              {a.nyheter.slice(0, 12).map((n, i) => {
                const rad = (
                  <>
                    <span className="block text-[14px] leading-snug text-white">{n.rubrik}</span>
                    <span className="tnum block pt-0.5 text-[12px] text-[var(--ink-3)]">{[n.datum, n.kalla].filter(Boolean).join(' · ')}</span>
                  </>
                );
                return (
                  <li key={i}>
                    {n.url ? (
                      <a href={n.url} target="_blank" rel="noopener noreferrer" className="tryck block px-4 py-3">{rad}</a>
                    ) : (
                      <div className="px-4 py-3">{rad}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </GlassCard>
        </>
      )}

      {a.agare.length > 0 && (
        <>
          <SectionTitle>Största ägarna</SectionTitle>
          <GlassCard>
            <BarList data={a.agare.toSorted((x, y) => y.kapital - x.kapital).map((x) => ({ label: x.namn, value: x.kapital, formatted: `${num(x.kapital, 1)} %`, meta: `${num(x.roster, 1)} % av rösterna` }))} />
          </GlassCard>
        </>
      )}
    </>
  );
}

/** Ett stort köp delas ofta upp på många dagar. Störst först. */
function perPerson(affarer: NonNullable<Analys['insyn']>['affarer']) {
  const per = new Map<string, (typeof affarer)[number] & { antal: number }>();
  for (const x of affarer) {
    const p = per.get(x.vem + x.typ);
    if (!p) per.set(x.vem + x.typ, { ...x, antal: 1 });
    else {
      p.varde += x.varde;
      p.antal++;
      if (x.datum > p.datum) p.datum = x.datum;
    }
  }
  return [...per.values()].sort((a, b) => b.varde - a.varde);
}

function Tal({ namn, varde }: { namn: string; varde: string }) {
  return (
    <div>
      <p className="micro">{namn}</p>
      <p className="tnum pt-1 text-[17px] font-semibold text-white">{varde}</p>
    </div>
  );
}

function Rapportkort({ rapport: r }: { rapport: Rapport }) {
  const [oppen, setOppen] = useState(false);
  return (
    <GlassCard className="lang space-y-3">
      <h3 className="text-[16px] font-semibold text-white">{r.period}</h3>
      <Text>{r.text}</Text>
      {oppen && (
        <ul className="space-y-1.5">
          {r.punkter.map((p) => (
            <li key={p} className="flex gap-2 text-[14px] leading-relaxed text-white/75">
              <span className="text-[var(--ink-3)]">·</span>
              <span>{p}</span>
            </li>
          ))}
        </ul>
      )}
      {r.punkter.length > 0 && (
        <button type="button" aria-expanded={oppen} onClick={() => setOppen(!oppen)} className="text-[14px] font-medium text-[var(--accent)]">
          {oppen ? 'Visa mindre' : 'Visa punkterna'}
        </button>
      )}
    </GlassCard>
  );
}

/** Några först, resten på begäran. */
function Fler<T>({ rader, antal, rita }: { rader: T[]; antal: number; rita: (v: T) => ReactNode }) {
  const [alla, setAlla] = useState(false);
  return (
    <div className="space-y-3">
      {(alla ? rader : rader.slice(0, antal)).map(rita)}
      {!alla && rader.length > antal && (
        <button type="button" onClick={() => setAlla(true)} className="px-1 py-1 text-[14px] font-medium text-[var(--accent)]">
          Visa {rader.length - antal} äldre
        </button>
      )}
    </div>
  );
}

/** Vad fonden äger. Ett bolag som går att slå upp är en länk. */
export function Innehall({ analys: a }: { analys: Analys }) {
  const delar: [string, Andel[]][] = [['Sektorer', a.sektorer], ['Länder', a.lander]];
  if (a.innehav.length + a.sektorer.length + a.lander.length === 0) {
    return (
      <GlassCard className="mt-6">
        <Text>Källan visar inte vad den här fonden äger.</Text>
      </GlassCard>
    );
  }
  return (
    <>
      {a.innehav.length > 0 && (
        <>
          <SectionTitle>Största innehaven</SectionTitle>
          <GlassCard className="lang !p-0 overflow-hidden">
            <ul className="divide-y divide-[var(--hair)]">
              {a.innehav.map((i) => {
                const rad = <Row label={i.namn} value={`${num(i.andel, 1)} %`} />;
                return <li key={i.namn}>{i.id ? <Link href={sida('aktie', i.id)} className="tryck block">{rad}</Link> : rad}</li>;
              })}
            </ul>
          </GlassCard>
          <p className="tnum px-1 pt-3 text-[12px] text-[var(--ink-3)]">
            Tillsammans {num(a.innehav.reduce((s, i) => s + i.andel, 0), 0)} % av fonden{a.innehavPer && `, per ${a.innehavPer}`}.
          </p>
        </>
      )}
      {delar.map(([rubrik, rader]) =>
        rader.length === 0 ? null : (
          <div key={rubrik}>
            <SectionTitle>{rubrik}</SectionTitle>
            <GlassCard>
              <BarList data={rader.map((r) => ({ label: r.namn, value: r.andel, formatted: pct(r.andel).replace('+', '') }))} />
            </GlassCard>
          </div>
        ),
      )}
    </>
  );
}
