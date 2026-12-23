'use client';

import { Button, Sheet } from 'konsta/react';
import { useState } from 'react';
import { useStore } from '@/lib/store';
import { talTillText, tolkaTal } from '@/lib/tal';
import { kontonamn, kontotext } from '@/lib/konton';
import { CASHFLOW_TYPES, type CashFlow, type CashFlowType } from '@/lib/types';
import { kr, today } from '@/lib/utils';
import { Falt, Valj } from './falt';
import { Kontoval, NYTT_KONTO } from './Konton';
import { Hinder, RaderaKnapp, SparFel } from './sparning';
import { GlassCard, Row, SectionTitle } from './ui';

const TYP: Record<CashFlowType, string> = {
  insattning: 'Insättning',
  uttag: 'Uttag',
  overforing: 'Överföring',
  utdelning: 'Utdelning',
  ranta: 'Ränta',
  avgift: 'Avgift',
  skatt: 'Skatt',
};

const MINUS: CashFlowType[] = ['uttag', 'avgift', 'skatt'];

/** Raderna bakom summorna för insatt, uttaget, utdelningar och avgifter. */
export function Kassaflodeslista({ onOppna }: { onOppna: (c: CashFlow | null) => void }) {
  const { state, removeCashflow } = useStore();
  const [alla, setAlla] = useState(false);
  const floden = state.cashflows;
  const konto = (c: CashFlow) => {
    const fran = kontotext(c, state.banker, state.konton);
    return c.type === 'overforing'
      ? `${fran} → ${kontonamn(c.tillKontoId, state.banker, state.konton) ?? 'borttaget konto'}`
      : fran;
  };

  return (
    <>
      <SectionTitle
        action={
          <button
            type="button"
            onClick={() => onOppna(null)}
            className="text-[13px] font-medium text-[var(--accent)]"
          >
            Lägg till
          </button>
        }
      >
        Insättningar och uttag
      </SectionTitle>
      <GlassCard className="!p-0 overflow-hidden">
        {floden.length === 0 ? (
          <p className="p-4 text-[14px] leading-relaxed text-[var(--ink-2)]">
            Inget inlagt än. Lägg in det du satt in och tagit ut, så syns hur mycket av värdet som är
            dina egna pengar.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--hair)]">
            {(alla ? floden : floden.slice(0, 5)).map((c) => (
              <li key={c.id} className="flex items-center">
                <div className="min-w-0 flex-1">
                  <Row
                    onClick={() => onOppna(c)}
                    label={TYP[c.type]}
                    sub={[c.date, konto(c), c.note].filter(Boolean).join(' · ')}
                    value={`${MINUS.includes(c.type) ? '−' : ''}${kr(c.amount)}`}
                  />
                </div>
                <RaderaKnapp
                  etikett={`Ta bort ${TYP[c.type].toLowerCase()} ${c.date}`}
                  fraga={`${TYP[c.type]} på ${kr(c.amount)} den ${c.date} försvinner.`}
                  onRadera={() => removeCashflow(c.id)}
                />
              </li>
            ))}
          </ul>
        )}
        {floden.length > 5 && (
          <button
            type="button"
            onClick={() => setAlla(!alla)}
            className="w-full border-t-[0.5px] border-[var(--hair)] py-3 text-[14px] font-medium text-[var(--accent)]"
          >
            {alla ? 'Visa färre' : `Visa alla ${floden.length}`}
          </button>
        )}
      </GlassCard>
    </>
  );
}

/** Ligger utanför varje Block, annars hamnar arket under tabbaren. */
export function Kassaflodesark({
  rad,
  onClose,
}: {
  /** Raden som ändras, null för en ny, undefined när arket är stängt. */
  rad: CashFlow | null | undefined;
  onClose: () => void;
}) {
  return (
    <Sheet opened={rad !== undefined} onBackdropClick={onClose} className="max-h-[90vh] overflow-auto">
      {rad !== undefined && <Formular rad={rad} onClose={onClose} />}
    </Sheet>
  );
}

function Formular({ rad, onClose }: { rad: CashFlow | null; onClose: () => void }) {
  const { state, saveCashflow } = useStore();
  const { konton } = state;
  const [f, setF] = useState(() => ({
    id: rad?.id ?? crypto.randomUUID(),
    type: rad?.type ?? ('insattning' as CashFlowType),
    date: rad?.date ?? today(),
    amount: rad ? talTillText(rad.amount) : '',
    kontoId:
      konton.find((k) => k.id === rad?.kontoId)?.id ??
      // Finns bara ett konto är valet givet. Finns inget skapas det här.
      (rad || konton.length > 1 ? '' : (konton[0]?.id ?? NYTT_KONTO)),
    tillKontoId: konton.find((k) => k.id === rad?.tillKontoId)?.id ?? '',
    note: rad?.note ?? '',
  }));
  const [sparar, setSparar] = useState(false);
  const [misslyckades, setMisslyckades] = useState(false);

  const belopp = tolkaTal(f.amount);
  const overforing = f.type === 'overforing';
  const hinder =
    f.amount.trim() === ''
      ? 'Fyll i belopp.'
      : belopp === undefined || belopp <= 0
        ? `Beloppet "${f.amount}" går inte att tolka. Skriv till exempel 5 000.`
        : !f.date
          ? 'Fyll i datum.'
          : f.kontoId === NYTT_KONTO || (overforing && f.tillKontoId === NYTT_KONTO)
            ? 'Skapa kontot först, eller välj ett som finns.'
            : f.kontoId === ''
              ? 'Välj konto.'
              : overforing && f.tillKontoId === ''
                ? 'Välj kontot pengarna flyttades till.'
                : overforing && f.tillKontoId === f.kontoId
                  ? 'Välj två olika konton.'
                  : null;

  async function spara() {
    setSparar(true);
    setMisslyckades(false);
    const ok = await saveCashflow({
      ...f,
      amount: belopp!,
      account: konton.find((k) => k.id === f.kontoId)!.typ,
      tillKontoId: overforing ? f.tillKontoId : undefined,
      note: f.note.trim() || undefined,
    });
    setSparar(false);
    if (ok) onClose();
    else setMisslyckades(true);
  }

  return (
    <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto mb-4 h-1 w-9 rounded-full bg-white/25" />
      <h2 className="text-[20px] font-semibold text-white">
        {rad ? 'Ändra' : f.type === 'uttag' ? 'Nytt' : 'Ny'} {TYP[f.type].toLowerCase()}
      </h2>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Valj
          label="Typ"
          value={f.type}
          onChange={(type) => setF({ ...f, type: type as CashFlowType })}
          options={CASHFLOW_TYPES.map((t) => [t, TYP[t]])}
        />
        <Falt
          label="Belopp, kr"
          numerisk
          value={f.amount}
          onChange={(amount) => setF({ ...f, amount })}
          placeholder="0"
        />
        <div className="col-span-2">
          <Falt label="Datum" typ="date" value={f.date} onChange={(date) => setF({ ...f, date })} />
        </div>
      </div>
      <div className="mt-3 space-y-3">
        <Kontoval
          label={overforing ? 'Från konto' : 'Konto'}
          value={f.kontoId}
          onChange={(kontoId) => setF((nu) => ({ ...nu, kontoId }))}
        />
        {overforing && (
          <Kontoval
            label="Till konto"
            value={f.tillKontoId}
            onChange={(tillKontoId) => setF((nu) => ({ ...nu, tillKontoId }))}
          />
        )}
        <Falt
          label="Notering"
          value={f.note}
          onChange={(note) => setF({ ...f, note })}
          placeholder="valfritt"
        />
      </div>
      <Hinder text={hinder} />
      {misslyckades && <SparFel />}
      <div className="mt-4 flex gap-2">
        <Button rounded outline onClick={onClose} className="flex-1">
          Avbryt
        </Button>
        <Button
          rounded
          onClick={() => void spara()}
          disabled={hinder !== null || sparar}
          className="btn-tron flex-[2]"
        >
          {sparar ? 'Sparar…' : 'Spara'}
        </Button>
      </div>
    </div>
  );
}
