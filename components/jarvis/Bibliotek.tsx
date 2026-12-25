'use client';

import { Button } from 'konsta/react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Falt } from '@/components/falt';
import { IconSamtal } from '@/components/icons';
import { RaderaKnapp } from '@/components/sparning';
import { EmptyState, GlassCard, SectionTitle } from '@/components/ui';
import { markera, pappersadress, perTid, utdrag, type Bit, type Samtalsrad } from '@/lib/jarvis/bibliotek';
import { SAMTAL_PER_SIDA } from '@/lib/jarvis/lager';
import { useStore } from '@/lib/store';
import { today } from '@/lib/utils';
import { useJarvislage } from './Jarvis';

const felet = (e: unknown) => (e instanceof Error ? e.message : 'Kunde inte läsa biblioteket.');

/** Alla samtal med Jarvis och alla frågor om papper, sökbara. */
export default function Bibliotek() {
  const { ready, jarvis } = useStore();
  const { oppna, oppen, svar } = useJarvislage();
  const [text, setText] = useState('');
  // Sökordet hör till raderna: träffarna ska inte märkas efter ett ord som inte är sökt än.
  const [lista, setLista] = useState<{ rader: Samtalsrad[]; sok: string; fler: boolean } | null>(null);
  const [fel, setFel] = useState<string | null>(null);
  const [laddar, setLaddar] = useState(false);
  const omgang = useRef(0);

  // Läses om när rutan stängs och när ett svar blir klart efter det, så att det nyss sagda finns med.
  useEffect(() => {
    if (!ready || oppen) return;
    const min = ++omgang.current;
    const id = setTimeout(async () => {
      try {
        const rader = await jarvis.lista(text, null);
        if (min !== omgang.current) return;
        setLista({ rader, sok: text, fler: rader.length === SAMTAL_PER_SIDA });
        setFel(null);
      } catch (e) {
        if (min === omgang.current) setFel(felet(e));
      }
    }, text ? 250 : 0);
    return () => {
      clearTimeout(id);
      // Ett svar på en äldre sökning får aldrig visas.
      omgang.current++;
    };
  }, [ready, oppen, svar, text, jarvis]);

  async function visaFler() {
    if (!lista) return;
    const min = omgang.current;
    setLaddar(true);
    try {
      const nya = await jarvis.lista(lista.sok, lista.rader.at(-1)!.senast);
      if (min === omgang.current) setLista({ ...lista, rader: [...lista.rader, ...nya], fler: nya.length === SAMTAL_PER_SIDA });
    } catch (e) {
      if (min === omgang.current) setFel(felet(e));
    }
    setLaddar(false);
  }

  async function radera(id: string) {
    try {
      await jarvis.radera(id);
      setLista((l) => l && { ...l, rader: l.rader.filter((r) => r.id !== id) });
      return true;
    } catch {
      return false;
    }
  }

  const tomt = lista?.rader.length === 0;
  return (
    <>
      {!(tomt && !lista.sok && !text) && (
        <GlassCard accent>
          <Falt label="Sök i allt som sagts" typ="search" value={text} onChange={setText} placeholder="Ett ord, en fond, ett bolag" />
        </GlassCard>
      )}
      {fel && <p role="alert" className="px-1 pt-3 text-[14px] text-[#ff6b4a]">{fel}</p>}
      {!lista && !fel && <p role="status" className="px-1 pt-4 text-[14px] text-[var(--ink-2)]">Läser…</p>}

      {tomt && (
        <div className="pt-3">
          {lista.sok.trim() ? (
            <EmptyState title="Inget hittat" body="Alla ord måste finnas i samma samtal. Prova färre eller kortare ord." />
          ) : (
            <EmptyState
              icon={<IconSamtal className="h-10 w-10" />}
              title="Inga samtal än"
              body="Allt du frågar Jarvis, och varje fråga om en aktie eller fond, samlas här och går att söka i."
              action={
                <Button rounded inline className="btn-tron mt-1 px-6" onClick={() => oppna()}>
                  Fråga Jarvis
                </Button>
              }
            />
          )}
        </div>
      )}

      {lista &&
        perTid(lista.rader, today()).map(([namn, rader]) => (
          <section key={namn} aria-label={namn}>
            <SectionTitle>{namn}</SectionTitle>
            <GlassCard className="lang !p-0 overflow-hidden">
              <ul className="divide-y divide-[var(--hair)]">
                {rader.map((r) => (
                  <li key={`${r.sort}${r.id}`} className="flex items-start">
                    {r.sort === 'jarvis' ? (
                      <>
                        <button type="button" onClick={() => oppna(r.id)} className="tryck relative min-w-0 flex-1 text-left">
                          <Rad rad={r} sok={lista.sok} />
                        </button>
                        <RaderaKnapp
                          etikett={`Ta bort samtalet ${r.rubrik}`}
                          fraga={r.antal === 1 ? 'Frågan och svaret försvinner.' : `Alla ${r.antal} frågor och svar i samtalet försvinner.`}
                          onRadera={() => radera(r.id)}
                          className="p-3"
                        />
                      </>
                    ) : (
                      <Link href={pappersadress(r)} className="tryck relative min-w-0 flex-1">
                        <Rad rad={r} sok={lista.sok} />
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </GlassCard>
          </section>
        ))}

      {lista?.fler && (
        <Button rounded outline className="mt-4" disabled={laddar} onClick={() => void visaFler()}>
          {laddar ? 'Hämtar…' : 'Visa äldre'}
        </Button>
      )}
    </>
  );
}

function Rad({ rad: r, sok }: { rad: Samtalsrad; sok: string }) {
  const nar = new Date(r.senast).toLocaleString('sv-SE', {
    timeZone: 'Europe/Stockholm',
    ...(today(new Date(r.senast)) === today() ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short' }),
  });
  return (
    <span className="block py-3 pl-4 pr-2">
      <span className="line-clamp-2 text-[15px] leading-snug font-medium break-words text-white">
        <Markt bitar={markera(r.rubrik, sok)} />
      </span>
      <span className="mt-1 line-clamp-2 text-[13px] leading-snug break-words text-[var(--ink-2)]">
        <Markt bitar={utdrag(r, sok)} />
      </span>
      <span className="tnum mt-1.5 block text-[12px] text-[var(--ink-3)]">
        {[nar, r.sort === 'papper' && (r.typ === 'aktie' ? 'Aktie' : 'Fond'), `${r.antal} ${r.antal === 1 ? 'fråga' : 'frågor'}`].filter(Boolean).join(' · ')}
      </span>
    </span>
  );
}

function Markt({ bitar }: { bitar: Bit[] }) {
  return bitar.map((b, i) =>
    b.traff ? (
      <mark key={i} className="bg-transparent font-semibold text-[var(--accent)]">
        {b.text}
      </mark>
    ) : (
      b.text
    ),
  );
}
