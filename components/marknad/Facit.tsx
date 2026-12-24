'use client';

import { Block } from 'konsta/react';
import { useEffect, useState } from 'react';
import { EmptyState, GlassCard, Row, SectionTitle, StatTile } from '@/components/ui';
import type { Facitrad } from '@/lib/marknad/lager';
import { INDEXFOND, MINST_DAGAR, traffbild, utfall } from '@/lib/marknad/uppfoljning';
import { useStore } from '@/lib/store';
import { num, pct, today } from '@/lib/utils';
import { Text } from './Omvarldsvy';
import { STATUS } from './Tipsvy';
import type { Tipslage } from './useTips';

/** Så gammal måste en mätpunkt vara för att säga något om poängen. */
const MINST_VECKOR = 4;

export default function Facit({ lage }: { lage: Tipslage }) {
  const { valutor } = useStore();
  const rader = (lage.tips ?? []).map((t) => ({ t, u: utfall(t, lage.priser.get(t.papper), lage.index, valutor.kurser) }));
  const bild = traffbild(rader.map((r) => r.u));

  return (
    <Block className="!mt-0 space-y-0">
      <SectionTitle>Tipsen mot en indexfond</SectionTitle>
      {rader.length === 0 ? (
        <EmptyState title="Inga tips än" body="Varje tips sparas med dagens kurs, och jämförs sedan med vad en vanlig global indexfond gett under samma tid." />
      ) : (
        <>
          {bild.skillnad === null ? (
            <GlassCard>
              <Text>
                Inget tips är äldre än {MINST_DAGAR} dagar. Innan dess visar siffrorna hur börsen gick den veckan, inte
                om tipset var bra.
              </Text>
            </GlassCard>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <StatTile label="Slog indexfonden" value={`${bild.slog} av ${bild.antal}`} hint={bild.unga ? `${bild.unga} är för nya eller saknar kurs` : undefined} />
              <StatTile
                label="Snitt mot index"
                value={pct(bild.skillnad).replace(' %', '')}
                hint="procentenheter"
                tone={bild.skillnad >= 0 ? 'up' : 'down'}
              />
            </div>
          )}
          <GlassCard className="!p-0 mt-3 overflow-hidden">
            <ul className="divide-y divide-[var(--hair)]">
              {rader.map(({ t, u }) => (
                <li key={t.id}>
                  <Row
                    label={t.namn}
                    sub={`${t.skapad.slice(0, 10)}${t.status === 'ny' ? '' : ` · ${STATUS[t.status].toLowerCase()}`}`}
                    value={
                      u ? (
                        <span className="flex flex-col items-end">
                          <span className={u.tips >= 0 ? '' : 'text-[#ff6b4a]'}>{pct(u.tips)}</span>
                          <span className="text-[12px] text-[var(--ink-3)]">index {u.index === null ? 'saknas' : pct(u.index)}</span>
                        </span>
                      ) : (
                        <span className="text-[13px] text-[var(--ink-3)]">kurs saknas</span>
                      )
                    }
                  />
                </li>
              ))}
            </ul>
          </GlassCard>
          <p className="px-1 pt-3 text-[12px] leading-relaxed text-[var(--ink-3)]">
            I kronor, mot {INDEXFOND.namn}. Aktier är utan utdelningar. Tips du valde bort räknas också, annars ser
            facit bättre ut än det är.
          </p>
        </>
      )}
      <Poangen />
    </Block>
  );
}

const DEL = ['Högst poäng', 'Näst högst', 'I mitten', 'Näst lägst', 'Lägst poäng'];

/** Gick det bättre för papperen med hög poäng? Visas först när det går att svara. */
function Poangen() {
  const { ready, marknad } = useStore();
  const { veckor, facit, version } = marknad;
  const [svar, setSvar] = useState<{ vecka: string | null; matbar: boolean; rader: Facitrad[] } | null>(null);
  const [fel, setFel] = useState<string | null>(null);
  useEffect(() => {
    if (!ready) return;
    let kvar = true;
    void (async () => {
      try {
        const forsta = (await veckor())[0] ?? null;
        const matbar = forsta !== null && forsta <= today(new Date(Date.now() - MINST_VECKOR * 7 * 86_400_000));
        const rader = matbar ? await facit(forsta) : [];
        if (kvar) setSvar({ vecka: forsta, matbar, rader });
      } catch (e) {
        if (kvar) setFel(e instanceof Error ? e.message : 'Facit gick inte att läsa.');
      }
    })();
    return () => {
      kvar = false;
    };
  }, [ready, veckor, facit, version]);

  return (
    <>
      <SectionTitle>Fungerar poängen?</SectionTitle>
      {fel ? (
        <p role="alert" className="px-1 text-[14px] text-[#ff6b4a]">
          {fel}
        </p>
      ) : !svar?.matbar ? (
        <GlassCard>
          <Text>
            {svar?.vecka
              ? `Mätningen började veckan ${svar.vecka}. Efter ${MINST_VECKOR} veckor visas här om papper med hög poäng gått bättre än de med låg. Ett svar att lita på tar minst ett år.`
              : 'Mätningen börjar när listorna lästs in första gången.'}
          </Text>
        </GlassCard>
      ) : (
        <>
          {(['fond', 'aktie'] as const).filter((slag) => svar.rader.some((r) => r.slag === slag)).map((slag) => (
            <GlassCard key={slag} className="!p-0 mb-3 overflow-hidden">
              <p className="micro px-4 pt-4 pb-1">{slag === 'fond' ? 'Fonder' : 'Aktier'}</p>
              <ul className="divide-y divide-[var(--hair)]">
                {svar.rader
                  .filter((r) => r.slag === slag)
                  .map((r) => (
                    <li key={r.femtedel}>
                      <Row label={DEL[r.femtedel - 1]} sub={`${num(r.antal)} st`} value={pct(r.utveckling)} />
                    </li>
                  ))}
              </ul>
            </GlassCard>
          ))}
          <p className="px-1 text-[12px] leading-relaxed text-[var(--ink-3)]">
            Det mittersta pappret i varje femtedel sedan {svar.vecka}, i egen valuta och utan utdelningar. Papper som
            lagts ner sedan dess saknas.
          </p>
        </>
      )}
    </>
  );
}
