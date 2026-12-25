'use client';

import { Block } from 'konsta/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { BEDOMNING } from '@/components/analys/Samtal';
import { Falt } from '@/components/falt';
import Shell from '@/components/Shell';
import { EmptyState, GlassCard, Row, SectionTitle } from '@/components/ui';
import { VALUTOR, valjNotering, type Notering } from '@/lib/kurstolk';
import type { Fragehuvud } from '@/lib/marknad/lager';
import { useStore } from '@/lib/store';
import type { Holding } from '@/lib/types';

const TYP = { aktie: 'Aktie', etf: 'Börshandlad fond', fond: 'Fond' } as const;
const sida = (n: { typ: string; id: string }) => `/kapital/analys/${n.typ}/${n.id}`;

async function slaUpp(q: string): Promise<Notering[]> {
  const res = await fetch(`/api/analys/sok?q=${encodeURIComponent(q)}`);
  const s = await res.json();
  if (!res.ok) throw new Error(s.message);
  return s.traffar;
}

export default function AnalyseraPage() {
  const { state, ready, marknad } = useStore();
  const router = useRouter();
  const [text, setText] = useState('');
  const [traffar, setTraffar] = useState<Notering[] | null>(null);
  const [fel, setFel] = useState<string | null>(null);
  const [fragat, setFragat] = useState<Fragehuvud[]>([]);
  const omgang = useRef(0);

  // Den som kommer från ett innehav ska rakt till pappret, om det går att avgöra vilket det är.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const sok = p.get('sok');
    if (!sok) return;
    window.history.replaceState(null, '', '/kapital/analys');
    void tillPappret(sok, p.get('valuta'));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- bara när sidan öppnas
  }, []);

  async function tillPappret(sok: string, valuta: string | null, namn = sok) {
    const min = ++omgang.current;
    setFel(null);
    const isin = /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(sok);
    try {
      const alla = await slaUpp(isin ? sok : sok.replace(/\.\w\w$/, '').replace(/-/g, ' '));
      const { vald } = valjNotering(alla, { nyckel: sok, ...(isin ? { isin: sok } : { ticker: sok }), valuta: VALUTOR.find((v) => v === valuta) });
      if (min !== omgang.current) return;
      if (vald) router.push(sida(vald));
      else setText(namn);
    } catch (e) {
      if (min === omgang.current) setFel(e instanceof Error ? e.message : 'Sökningen svarade inte.');
    }
  }

  useEffect(() => {
    const q = text.trim();
    if (q.length < 2) {
      setTraffar(null);
      return;
    }
    const min = ++omgang.current;
    const id = setTimeout(async () => {
      try {
        const nya = await slaUpp(q);
        if (min !== omgang.current) return;
        setTraffar(nya);
        setFel(null);
      } catch (e) {
        if (min === omgang.current) setFel(e instanceof Error ? e.message : 'Sökningen svarade inte.');
      }
    }, 350);
    return () => {
      clearTimeout(id);
      // Ett svar på en äldre sökning får aldrig visas.
      omgang.current++;
    };
  }, [text]);

  const { senasteFragor } = marknad;
  useEffect(() => {
    if (!ready) return;
    let kvar = true;
    // Utan listan går det fortfarande att söka.
    senasteFragor().then((f) => kvar && setFragat(f), (e) => console.error('fragor', e));
    return () => {
      kvar = false;
    };
  }, [ready, senasteFragor]);

  const egna = state.holdings.filter((h) => h.kind !== 'krypto' && h.kind !== 'ranta');
  const oppna = (h: Holding) => void tillPappret(h.isin ?? h.ticker ?? h.name, h.currency, h.name);

  return (
    <Shell title="Analysera" subtitle="Aktier, fonder och börshandlade fonder">
      <Block className="!mt-3 !mb-0">
        <Link href="/kapital" prefetch className="inline-block py-1 text-[14px] font-medium text-[var(--accent)]">
          Till Kapital
        </Link>
        <GlassCard accent className="mt-3">
          <Falt label="Sök" value={text} onChange={setText} placeholder="Investor, AAPL eller ett ISIN" />
        </GlassCard>
        {fel && <p role="alert" className="px-1 pt-3 text-[14px] text-[#ff6b4a]">{fel}</p>}

        {traffar ? (
          <div className="pt-3">
            {traffar.length === 0 ? (
              <EmptyState title="Inget hittat" body="Prova ett kortare ord, tickern eller ISIN." />
            ) : (
              <GlassCard className="!p-0 overflow-hidden">
                <ul className="divide-y divide-[var(--hair)]">
                  {traffar.map((n) => (
                    <li key={n.id}>
                      <Link href={sida(n)} className="tryck block">
                        <Row label={n.titel} sub={TYP[n.typ]} value={<span className="text-[13px] text-[var(--ink-3)]">{n.valuta}</span>} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </GlassCard>
            )}
          </div>
        ) : (
          <>
            {fragat.length > 0 && (
              <>
                <SectionTitle>Senast frågat om</SectionTitle>
                <GlassCard className="!p-0 overflow-hidden">
                  <ul className="divide-y divide-[var(--hair)]">
                    {fragat.map((f) => (
                      <li key={f.id}>
                        <Link href={sida({ typ: f.typ, id: f.papper })} className="tryck block">
                          <Row
                            label={f.namn}
                            sub={`${f.skapad.slice(0, 10)} · ${f.fraga.length > 70 ? `${f.fraga.slice(0, 70)}…` : f.fraga}`}
                            value={
                              f.bedomning && <span style={{ color: BEDOMNING[f.bedomning][1] }}>{BEDOMNING[f.bedomning][0]}</span>
                            }
                          />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </GlassCard>
              </>
            )}
            {egna.length > 0 && (
              <>
                <SectionTitle>Dina innehav</SectionTitle>
                <GlassCard className="!p-0 overflow-hidden">
                  <ul className="divide-y divide-[var(--hair)]">
                    {egna.map((h) => (
                      <li key={h.id}>
                        <Row onClick={() => oppna(h)} label={h.name} value={<span className="text-[13px] text-[var(--ink-3)]">{h.currency}</span>} />
                      </li>
                    ))}
                  </ul>
                </GlassCard>
              </>
            )}
          </>
        )}
      </Block>
    </Shell>
  );
}
