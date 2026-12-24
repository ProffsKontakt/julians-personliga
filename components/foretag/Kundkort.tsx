'use client';

import { Button } from 'konsta/react';
import { useState, type ReactNode } from 'react';
import Sidopanel from '@/components/Sidopanel';
import { Chip, Inset, RuleHeading } from '@/components/ui';
import { isWon, tb, tg } from '@/lib/analytics';
import { kostnadOkand, STATUS_META } from '@/lib/foretag';
import { PRODUKT_META } from '@/lib/saljanalys';
import type { Deal } from '@/lib/types';
import { kr, num } from '@/lib/utils';

const dagar = (d: Deal) => Math.round((Date.parse(d.stangd!) - Date.parse(d.oppnad)) / 86_400_000);

/** Allt appen vet om en affär. Det som är okänt sägs vara okänt. */
export default function Kundkort({
  deal,
  onClose,
  onAndra,
}: {
  deal?: Deal;
  onClose: () => void;
  /** Bara för handskrivna affärer. Hubbens ändras i hubben. */
  onAndra: (d: Deal) => void;
}) {
  // Kortet visar affären även medan det glider ut.
  const [senast, setSenast] = useState(deal);
  if (deal && deal !== senast) setSenast(deal);
  const d = deal ?? senast;

  return (
    <Sidopanel opened={!!deal} onClose={onClose} etikett="Kundkort">
      {d && <Innehallet d={d} onAndra={() => onAndra(d)} />}
    </Sidopanel>
  );
}

const kalla = (faktura: boolean) => (faktura ? 'Ur leverantörsfakturor' : 'Ur kalkylen, ingen faktura än');

function Innehallet({ d, onAndra }: { d: Deal; onAndra: () => void }) {
  const grad = tg(d);
  const i = d.innehall;
  const okand = kostnadOkand(d);
  return (
    <>
      <h2 className="text-[26px] leading-tight font-semibold tracking-tight text-white">{d.kund}</h2>
      {d.titel !== d.kund && <p className="mt-1 text-[15px] text-[var(--ink-2)]">{d.titel}</p>}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Chip color="var(--accent)">{STATUS_META[d.status].label}</Chip>
        {i?.produkter.map((p) => <Chip key={p}>{PRODUKT_META[p]}</Chip>)}
      </div>

      <Inset className="mt-5 px-4 py-4">
        <span className="micro">Värde ex moms</span>
        <p className="tnum mt-1 text-[32px] leading-tight font-semibold text-white">{kr(d.varde)}</p>
        <dl className="mt-3 grid grid-cols-3 gap-3">
          <Tal etikett="Kostnad">{okand ? 'Okänd' : kr(d.rorligKostnad)}</Tal>
          <Tal etikett="TB">{okand ? '–' : kr(tb(d))}</Tal>
          <Tal etikett="TG">{grad !== undefined ? `${grad.toFixed(0)} %` : '–'}</Tal>
        </dl>
      </Inset>

      {d.kostnad && (
        <>
          <RuleHeading>Kostnaden</RuleHeading>
          <Lista>
            <Post etikett="Material" under={kalla(d.kostnad.material_faktura)}>{kr(d.kostnad.material)}</Post>
            <Post etikett="Arbete" under={kalla(d.kostnad.arbete_faktura)}>{kr(d.kostnad.arbete)}</Post>
          </Lista>
        </>
      )}
      {okand && isWon(d) && (
        <p className="mt-4 text-[14px] leading-relaxed text-[var(--ink-2)]">
          Affären räknas i omsättningen men inte i täckningsbidraget. Kostnaden blir känd när både
          material och arbete är fakturerade och kopplade till affären i hubben.
        </p>
      )}
      {d.ursprung === 'crm' && !i && (
        <p className="mt-4 text-[14px] leading-relaxed text-[var(--ink-2)]">
          Vad affären innehåller är okänt. Hubben har ingen signerad offert för den, eller så är den
          inte hämtad sedan innehållet kom med. Tryck på Hämta nu för att prova igen.
        </p>
      )}
      {i?.batteri && (
        <>
          <RuleHeading>Batteri</RuleHeading>
          <Lista>
            <Post etikett="Märke">{i.batteri.marke}</Post>
            {i.batteri.modell && i.batteri.modell !== i.batteri.marke && (
              <Post etikett="Modell">{i.batteri.modell}</Post>
            )}
            <Post etikett="Storlek">
              {i.batteri.kwh !== null ? `${num(i.batteri.kwh, i.batteri.kwh % 1 ? 2 : 0)} kWh` : 'Okänd'}
            </Post>
          </Lista>
        </>
      )}
      {i && i.rader.length > 0 && (
        <>
          <RuleHeading>I offerten</RuleHeading>
          <Lista>
            {i.paneler !== null && <Post etikett="Solpaneler">{num(i.paneler)} st</Post>}
            {i.rader.map((r, n) => (
              <Post key={n} etikett={r.namn} under={r.kategori}>
                {num(r.antal, r.antal % 1 ? 1 : 0)} st
              </Post>
            ))}
          </Lista>
        </>
      )}

      <RuleHeading>Affären</RuleHeading>
      <Lista>
        {d.saljare && <Post etikett="Säljare">{d.saljare}</Post>}
        <Post etikett="Källa">{d.kalla ?? 'Okänd'}</Post>
        <Post etikett="Öppnad">{d.oppnad}</Post>
        {d.stangd && <Post etikett={isWon(d) ? 'Vunnen' : 'Stängd'}>{d.stangd}</Post>}
        {d.stangd && <Post etikett="Tid till avslut">{num(dagar(d))} dagar</Post>}
        {typeof d.sannolikhet === 'number' && <Post etikett="Sannolikhet">{d.sannolikhet} %</Post>}
      </Lista>
      {d.note && <p className="mt-3 text-[14px] leading-relaxed text-[var(--ink-2)]">{d.note}</p>}

      {d.ursprung === 'crm' ? (
        <p className="mt-6 text-[13px] leading-relaxed text-[var(--ink-3)]">
          Hämtad från hubben. Ändringar görs där.
        </p>
      ) : (
        <Button rounded outline className="mt-6" onClick={onAndra}>
          Ändra affären
        </Button>
      )}
    </>
  );
}

function Tal({ etikett, children }: { etikett: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[12px] text-[var(--ink-3)]">{etikett}</dt>
      <dd className="tnum mt-0.5 text-[15px] font-medium text-white">{children}</dd>
    </div>
  );
}

export function Lista({ children }: { children: ReactNode }) {
  return (
    <Inset className="overflow-hidden">
      <dl className="divide-y divide-[var(--hair)]">{children}</dl>
    </Inset>
  );
}

export function Post({
  etikett,
  under,
  children,
}: {
  etikett: string;
  under?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-4 py-2.5 text-[14px]">
      <dt className="min-w-0 text-[var(--ink-2)]">
        {etikett}
        {under && <span className="block text-[12px] text-[var(--ink-3)]">{under}</span>}
      </dt>
      <dd className="tnum shrink-0 text-right font-medium text-white">{children}</dd>
    </div>
  );
}
