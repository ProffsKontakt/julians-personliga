'use client';

import { useState } from 'react';
import Sidopanel from '@/components/Sidopanel';
import { Inset, RuleHeading } from '@/components/ui';
import { MINST_AVGJORDA, type Grupp, type Jamforelse } from '@/lib/saljanalys';
import { kr, num } from '@/lib/utils';

const pc = (n?: number) => (n === undefined ? '–' : `${n.toFixed(0)} %`);
const MATT: [string, (g: Grupp) => string][] = [
  ['Vinstfrekvens', (g) => pc(g.vinstfrekvens)],
  ['Snittaffär', (g) => (g.snittaffar === undefined ? '–' : kr(g.snittaffar))],
  ['Täckningsgrad', (g) => pc(g.tg)],
  ['TB per vunnen affär', (g) => (g.antalVunna > g.antalUtanKostnad ? kr(g.tb / (g.antalVunna - g.antalUtanKostnad)) : '–')],
  ['Två eller fler produkter', (g) => pc(g.fleraProdukter)],
  ['Säljcykel, median', (g) => (g.saljcykelDagar === undefined ? '–' : `${num(g.saljcykelDagar)} d`)],
];

/** En säljare bredvid alla andra. Visar var skillnaden sitter, inte varför. */
export default function Saljarkort({
  jamforelse,
  onClose,
}: {
  jamforelse?: Jamforelse;
  onClose: () => void;
}) {
  const [senast, setSenast] = useState(jamforelse);
  if (jamforelse && jamforelse !== senast) setSenast(jamforelse);
  const j = jamforelse ?? senast;
  const avgjorda = j ? j.saljare.antalVunna + j.saljare.antalForlorade : 0;

  return (
    <Sidopanel opened={!!jamforelse} onClose={onClose} etikett="Säljare">
      {j && (
        <>
          <h2 className="text-[26px] leading-tight font-semibold tracking-tight text-white">{j.saljare.namn}</h2>
          <p className="mt-1 text-[15px] text-[var(--ink-2)]">
            {j.saljare.antalVunna} vunna, {j.saljare.antalForlorade} förlorade · TB {kr(j.saljare.tb)}
          </p>
          {avgjorda < MINST_AVGJORDA && (
            <p className="mt-3 text-[14px] leading-relaxed text-[#ff6b4a]">
              Bara {avgjorda} avgjorda affärer i perioden. Det är för få för att säga något säkert.
            </p>
          )}

          <RuleHeading>Mot övriga säljare</RuleHeading>
          <Tabell
            rader={MATT.map(([namn, visa]) => [namn, visa(j.saljare), visa(j.ovriga)])}
            rubrik="Mått"
          />

          {j.kallor.length > 0 && (
            <>
              <RuleHeading>Vinstfrekvens per leadkälla</RuleHeading>
              <Tabell
                rubrik="Källa"
                rader={j.kallor.map((k) => [
                  `${k.namn} (${k.saljare.antalVunna + k.saljare.antalForlorade} st)`,
                  pc(k.saljare.vinstfrekvens),
                  pc(k.ovriga?.vinstfrekvens),
                ])}
              />
              <p className="mt-3 text-[13px] leading-relaxed text-[var(--ink-3)]">
                Jämför inom samma källa först. Den som får lättare leads ser annars ut som en bättre
                säljare.
              </p>
            </>
          )}
        </>
      )}
    </Sidopanel>
  );
}

function Tabell({ rubrik, rader }: { rubrik: string; rader: [string, string, string][] }) {
  return (
    <Inset className="px-4 py-1">
      <table className="w-full text-[14px]">
        <thead>
          <tr className="text-[12px] text-[var(--ink-3)]">
            <th className="py-2 text-left font-normal">{rubrik}</th>
            <th className="py-2 pl-3 text-right font-normal">Säljaren</th>
            <th className="py-2 pl-3 text-right font-normal">Övriga</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--hair)]">
          {rader.map(([namn, egen, andras]) => (
            <tr key={namn} className="border-t border-[var(--hair)]">
              <th scope="row" className="py-2.5 text-left font-normal text-[var(--ink-2)]">{namn}</th>
              <td className="tnum py-2.5 pl-3 text-right font-semibold whitespace-nowrap text-white">{egen}</td>
              <td className="tnum py-2.5 pl-3 text-right whitespace-nowrap text-[var(--ink-2)]">{andras}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Inset>
  );
}
