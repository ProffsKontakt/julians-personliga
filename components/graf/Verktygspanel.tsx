'use client';

import { useState } from 'react';
import { Falt } from '@/components/falt';
import { IconPlus, IconTrash } from '@/components/icons';
import Sidopanel from '@/components/Sidopanel';
import { Inset, SectionTitle } from '@/components/ui';
import { tolkaTal } from '@/lib/tal';
import { gar, installt, VERKTYG, verktyget, type Ljus, type Verktyg } from '@/lib/teknik/verktyg';
import { HOGST } from './farger';
import type { Valt } from './Graf';

const GRUPPER: Verktyg['grupp'][] = ['Trend', 'Fart', 'Svängning', 'Volym'];

/** Färdiga uppsättningar för den som inte vet var man börjar. */
const MALLAR: [string, Valt[]][] = [
  ['Trend', [{ id: 'sma', p: { n: 50 } }, { id: 'sma', p: { n: 200 } }, { id: 'adx', p: {} }]],
  ['Fart', [{ id: 'ema', p: { n: 20 } }, { id: 'rsi', p: {} }, { id: 'macd', p: {} }]],
  ['Svängning', [{ id: 'bollinger', p: {} }, { id: 'atr', p: {} }]],
];

export default function Verktygspanel({
  opened,
  onClose,
  valda,
  onValda,
  ljus,
}: {
  opened: boolean;
  onClose: () => void;
  valda: Valt[];
  onValda: (v: Valt[]) => void;
  ljus: Ljus[];
}) {
  const antal = (plats: Verktyg['plats']) => valda.filter((x) => verktyget(x.id)?.plats === plats).length;
  const fullt = { kurs: antal('kurs') >= HOGST, egen: antal('egen') >= HOGST };
  return (
    <Sidopanel opened={opened} onClose={onClose} etikett="Verktyg" rubrik={<h2 className="text-[20px] font-semibold text-white">Verktyg</h2>}>
      <div className="space-y-2 pt-3">
        <div className="flex flex-wrap gap-2">
          {MALLAR.map(([namn, m]) => (
            <button key={namn} type="button" onClick={() => onValda(m)} className="tryck rounded-full border border-[var(--hair)] px-3.5 py-2 text-[14px] text-white">
              Mall: {namn}
            </button>
          ))}
          {valda.length > 0 && (
            <button type="button" onClick={() => onValda([])} className="tryck rounded-full px-3.5 py-2 text-[14px] text-[var(--ink-2)]">
              Ta bort alla
            </button>
          )}
        </div>
        {valda.map(({ id, p }, i) => {
          const v = verktyget(id);
          return (
            v && (
              <Inset key={`${id}${i}`} className="space-y-3 p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[15px] font-medium text-white">{v.namn}</span>
                  <button
                    type="button"
                    aria-label={`Ta bort ${v.namn}`}
                    onClick={() => onValda(valda.filter((_, j) => j !== i))}
                    className="tryck -m-2 flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-2)]"
                  >
                    <IconTrash className="h-5 w-5" />
                  </button>
                </div>
                {v.falt.length > 0 && (
                  <div className="grid grid-cols-3 gap-2.5">
                    {v.falt.map((f) => (
                      <Tal
                        key={f.nyckel}
                        label={f.namn}
                        varde={installt(v, p)[f.nyckel]}
                        minst={f.minst}
                        hogst={f.hogst}
                        onVarde={(x) => onValda(valda.map((y, j) => (j === i ? { id, p: { ...y.p, [f.nyckel]: x } } : y)))}
                      />
                    ))}
                  </div>
                )}
                {!gar(v, ljus) && <p className="text-[13px] text-[#ff6b4a]">Kurserna för det här pappret saknar det verktyget behöver.</p>}
              </Inset>
            )
          );
        })}
        {(fullt.kurs || fullt.egen) && (
          <p className="px-1 text-[13px] text-[var(--ink-3)]">
            Högst {HOGST} {fullt.kurs ? 'på kursen' : ''}{fullt.kurs && fullt.egen ? ' och ' : ''}{fullt.egen ? `${fullt.kurs ? HOGST : ''} i egna rutor` : ''}. Fler går inte att skilja åt.
          </p>
        )}
        {GRUPPER.map((g) => (
          <section key={g}>
            <SectionTitle>{g}</SectionTitle>
            <ul className="divide-y divide-[var(--hair)]">
              {VERKTYG.filter((v) => v.grupp === g).map((v) => {
                const nej = !gar(v, ljus) ? 'Går inte för det här pappret: källan saknar högsta och lägsta eller volym.' : null;
                return (
                  <li key={v.id}>
                    <button
                      type="button"
                      disabled={nej !== null || fullt[v.plats]}
                      onClick={() => onValda([...valda, { id: v.id, p: {} }])}
                      className="tryck flex w-full items-start gap-3 py-3 text-left disabled:opacity-45"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] text-white">{v.namn}</span>
                        <span className="block text-[13px] leading-snug text-[var(--ink-2)]">{nej ?? v.om}</span>
                      </span>
                      <IconPlus className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </Sidopanel>
  );
}

/** Skrivs fritt och börjar gälla när talet går att läsa och ligger i spannet. */
export function Tal({ label, varde, minst, hogst, onVarde }: { label: string; varde: number; minst: number; hogst: number; onVarde: (v: number) => void }) {
  const [text, setText] = useState(String(varde).replace('.', ','));
  const v = tolkaTal(text);
  const ok = v !== undefined && v >= minst && v <= hogst;
  return (
    <div>
      <Falt
        label={label}
        numerisk
        value={text}
        onChange={(t) => {
          setText(t);
          const n = tolkaTal(t);
          if (n !== undefined && n >= minst && n <= hogst) onVarde(n);
        }}
      />
      {!ok && <p className="pt-1 text-[12px] text-[#ff6b4a]">{String(minst).replace('.', ',')} till {String(hogst).replace('.', ',')}</p>}
    </div>
  );
}
