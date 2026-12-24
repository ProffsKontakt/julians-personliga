'use client';

import { Block, Button } from 'konsta/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Falt, Valj } from '@/components/falt';
import { EmptyState, GlassCard, Row, SectionTitle } from '@/components/ui';
import { PER_SIDA, type Marknadslage, type Sortering } from '@/lib/marknad/lager';
import type { Papper, Slag } from '@/lib/marknad/papper';
import { useStore } from '@/lib/store';
import { num, pct } from '@/lib/utils';
import Papperspanel from './Papperspanel';

const SORT: Record<Slag, [Sortering, string][]> = {
  fond: [
    ['poang', 'Högst poäng'],
    ['avgift', 'Lägst avgift'],
    ['ar1', 'Bäst senaste året'],
    ['ar3', 'Bäst på tre år'],
    ['agare', 'Flest ägare'],
  ],
  aktie: [
    ['poang', 'Högst poäng'],
    ['pe', 'Lägst P/E'],
    ['utdelning', 'Högst utdelning'],
    ['ar1', 'Bäst senaste året'],
    ['agare', 'Flest ägare'],
  ],
};

/** Alla fonder eller aktier, sökbara och sorterade. */
export default function Lista({ slag, lage }: { slag: Slag; lage: Marknadslage[] }) {
  const { state, marknad } = useStore();
  const [grupp, setGrupp] = useState('');
  const [text, setText] = useState('');
  const [sortering, setSortering] = useState<Sortering>('poang');
  const [rader, setRader] = useState<Papper[] | null>(null);
  const [fler, setFler] = useState(false);
  const [laddar, setLaddar] = useState(false);
  const [fel, setFel] = useState<string | null>(null);
  const [visad, setVisad] = useState<{ papper: Papper; opened: boolean } | null>(null);
  const omgang = useRef(0);

  const { sok, version } = marknad;
  const las = useMemo(
    () => async (fran: number) => {
      const min = ++omgang.current;
      setLaddar(true);
      setFel(null);
      try {
        const nya = await sok({ slag, grupp, text, sortering }, fran);
        // Ett äldre svar får aldrig skriva över ett nyare.
        if (min !== omgang.current) return;
        setRader((innan) => (fran === 0 ? nya : [...(innan ?? []), ...nya]));
        setFler(nya.length === PER_SIDA);
      } catch (e) {
        if (min === omgang.current) setFel(e instanceof Error ? e.message : 'Listan gick inte att läsa.');
      }
      if (min === omgang.current) setLaddar(false);
    },
    [sok, slag, grupp, text, sortering],
  );
  useEffect(() => {
    // Sökningen väntar tills man skrivit klart.
    const id = setTimeout(() => void las(0), text ? 300 : 0);
    return () => clearTimeout(id);
  }, [las, text, version]);

  const grupper = lage.filter((l) => l.slag === slag);
  const isin = new Set(state.holdings.map((h) => h.isin).filter(Boolean));
  const namn = new Set(state.holdings.map((h) => h.name.toLowerCase()));
  const ager = (p: Papper) => (p.isin !== null && isin.has(p.isin)) || namn.has(p.namn.toLowerCase());

  return (
    <Block className="!mt-0 space-y-0">
      <SectionTitle>
        {num(grupper.reduce((a, g) => a + g.antal, 0))} {slag === 'fond' ? 'fonder' : 'aktier'}
      </SectionTitle>
      <GlassCard className="grid grid-cols-2 gap-3">
        <Valj
          label={slag === 'fond' ? 'Fondslag' : 'Sektor'}
          value={grupp}
          onChange={setGrupp}
          options={[['', 'Alla'], ...grupper.map((g): [string, string] => [g.grupp, `${g.grupp} (${g.antal})`])]}
        />
        <Valj label="Ordning" value={sortering} onChange={(v) => setSortering(v as Sortering)} options={SORT[slag]} />
        <div className="col-span-2">
          <Falt label="Sök" value={text} onChange={setText} placeholder={slag === 'fond' ? 'Global' : 'Investor'} />
        </div>
      </GlassCard>

      {fel && (
        <p role="alert" className="px-1 pt-3 text-[14px] text-[#ff6b4a]">
          {fel}
        </p>
      )}

      <div className="pt-3">
        {rader?.length === 0 ? (
          <EmptyState title="Inget hittat" body="Prova ett kortare ord eller ett annat urval." />
        ) : (
          rader && (
            <GlassCard className="!p-0 overflow-hidden">
              <ul className="divide-y divide-[var(--hair)]" aria-busy={laddar}>
                {rader.map((p) => (
                  <li key={p.id}>
                    <Row
                      onClick={() => setVisad({ papper: p, opened: true })}
                      label={p.namn}
                      sub={[ager(p) && 'Du äger den', p.grupp, ...detaljer(p)].filter(Boolean).join(' · ')}
                      value={
                        p.poang === null ? (
                          <span className="text-[13px] text-[var(--ink-3)]">ingen poäng</span>
                        ) : (
                          <span className="text-[17px] font-semibold text-[var(--accent)]">{p.poang}</span>
                        )
                      }
                    />
                  </li>
                ))}
              </ul>
            </GlassCard>
          )
        )}
        {fler && (
          <Button rounded outline disabled={laddar} onClick={() => void las(rader!.length)} className="mt-3">
            Visa fler
          </Button>
        )}
      </div>

      <Papperspanel
        papper={visad?.papper ?? null}
        opened={visad?.opened ?? false}
        ager={visad ? ager(visad.papper) : false}
        onClose={() => setVisad((v) => v && { ...v, opened: false })}
      />
    </Block>
  );
}

function detaljer({ slag, tal }: Papper): string[] {
  const ut: string[] = [];
  if (slag === 'fond' && tal.avgift !== undefined) ut.push(`avgift ${num(tal.avgift, 2)} %`);
  if (slag === 'aktie' && tal.pe !== undefined) ut.push(tal.pe < 0 ? 'förlust' : `P/E ${num(tal.pe, 0)}`);
  if (tal.ar1 !== undefined) ut.push(`${pct(tal.ar1, 0)} på ett år`);
  return ut;
}
