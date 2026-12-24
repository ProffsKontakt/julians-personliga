'use client';

import { Button, Sheet } from 'konsta/react';
import { useState } from 'react';
import { useStore } from '@/lib/store';
import { talTillText, tolkaTal } from '@/lib/tal';
import { efterSaldot, kontonamn, kontotext, medCash } from '@/lib/konton';
import { CASHFLOW_TYPES, type CashFlow, type CashFlowType, type Konto } from '@/lib/types';
import { kr, num, today } from '@/lib/utils';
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
  kop: 'Köp',
  salj: 'Försäljning',
};

const MINUS: CashFlowType[] = ['uttag', 'avgift', 'skatt', 'kop'];

/** Raderna som gör historiken: pengar in och ut, köp och försäljningar. */
export function Kassaflodeslista({ onOppna }: { onOppna: (c: CashFlow | null) => void }) {
  const { state, removeCashflow, angraHandel } = useStore();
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
        Transaktioner
      </SectionTitle>
      <GlassCard className="!p-0 overflow-hidden">
        {floden.length === 0 ? (
          <p className="p-4 text-[14px] leading-relaxed text-[var(--ink-2)]">
            Inget inlagt än. Lägg in det du satt in och tagit ut. Då följer cashen med, och det går
            att se vad dina egna pengar har vuxit till.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--hair)]">
            {(alla ? floden : floden.slice(0, 5)).map((c) => (
              <li key={c.id} className="flex items-center">
                <div className="min-w-0 flex-1">
                  <Row
                    // Ett köp har redan räknat om innehavet. Det ångras, det ändras inte.
                    onClick={c.antal === undefined ? () => onOppna(c) : undefined}
                    label={c.papper ? `${TYP[c.type]}: ${c.papper}` : TYP[c.type]}
                    sub={[
                      c.date,
                      konto(c),
                      c.antal !== undefined && `${num(c.antal, c.antal % 1 ? 2 : 0)} andelar`,
                      c.vinst !== undefined && `${c.vinst < 0 ? 'förlust' : 'vinst'} ${kr(Math.abs(c.vinst))}`,
                      c.note,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    value={`${MINUS.includes(c.type) ? '−' : ''}${kr(c.amount)}`}
                  />
                </div>
                <RaderaKnapp
                  etikett={`Ta bort ${TYP[c.type].toLowerCase()} ${c.date}`}
                  fraga={`${TYP[c.type]} på ${kr(c.amount)} den ${c.date} försvinner.${
                    c.antal === undefined
                      ? ''
                      : c.holdingId
                        ? ` ${c.papper} får tillbaka det antal och GAV det hade före.`
                        : ` ${c.papper} finns inte kvar bland innehaven och kommer inte tillbaka av sig självt.`
                  }`}
                  onRadera={() => (c.antal === undefined ? removeCashflow(c.id) : angraHandel(c.id))}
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

/** En ny insättning med en del redan ifyllt. */
export type Utkast = { utkast: true } & Partial<Pick<CashFlow, 'amount' | 'kontoId' | 'note'>>;

/** Ligger utanför varje Block, annars hamnar arket under tabbaren. */
export function Kassaflodesark({
  rad,
  onClose,
}: {
  /** Raden som ändras, null eller ett utkast för en ny, undefined när arket är stängt. */
  rad: CashFlow | Utkast | null | undefined;
  onClose: () => void;
}) {
  return (
    <Sheet opened={rad !== undefined} onBackdropClick={onClose} className="max-h-[90vh] overflow-auto">
      {rad !== undefined && <Formular start={rad} onClose={onClose} />}
    </Sheet>
  );
}

function Formular({ start, onClose }: { start: CashFlow | Utkast | null; onClose: () => void }) {
  const { state, saveCashflow, valutor } = useStore();
  const { konton } = state;
  const utkast = start && 'utkast' in start ? start : null;
  const rad = start && 'utkast' in start ? null : start;
  const [sparade, setSparade] = useState(0);
  const [f, setF] = useState(() => ({
    id: rad?.id ?? crypto.randomUUID(),
    type: rad?.type ?? ('insattning' as CashFlowType),
    // Ett utkast för gamla insättningar vet inte dagen. Då får den inte bli dagens.
    date: rad?.date ?? (utkast?.note ? '' : today()),
    amount: start?.amount ? talTillText(start.amount) : '',
    kontoId:
      konton.find((k) => k.id === start?.kontoId)?.id ??
      // Finns bara ett konto är valet givet. Finns inget skapas det här.
      (rad || konton.length > 1 ? '' : (konton[0]?.id ?? NYTT_KONTO)),
    tillKontoId: konton.find((k) => k.id === rad?.tillKontoId)?.id ?? '',
    note: start?.note ?? '',
    skapad: rad?.skapad ?? new Date().toISOString(),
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
          : f.date > today()
            ? 'Välj en dag som varit, senast i dag.'
          : f.kontoId === NYTT_KONTO || (overforing && f.tillKontoId === NYTT_KONTO)
            ? 'Skapa kontot först, eller välj ett som finns.'
            : f.kontoId === ''
              ? 'Välj konto.'
              : overforing && f.tillKontoId === ''
                ? 'Välj kontot pengarna flyttades till.'
                : overforing && f.tillKontoId === f.kontoId
                  ? 'Välj två olika konton.'
                  : null;

  const nyRad = (): CashFlow => ({
    ...f,
    amount: belopp!,
    account: konton.find((k) => k.id === f.kontoId)!.typ,
    tillKontoId: overforing ? f.tillKontoId : undefined,
    note: f.note.trim() || undefined,
  });

  async function spara(fler: boolean) {
    setSparar(true);
    setMisslyckades(false);
    const ok = await saveCashflow(nyRad());
    setSparar(false);
    setMisslyckades(!ok);
    if (!ok) return;
    if (!fler) return onClose();
    // Samma belopp och konto igen, men dagen måste väljas på nytt.
    setSparade((n) => n + 1);
    setF((nu) => ({ ...nu, id: crypto.randomUUID(), date: nu.date === f.date ? '' : nu.date, skapad: new Date().toISOString() }));
  }

  const foljd =
    hinder === null
      ? medCash(konton, [...state.cashflows.filter((c) => c.id !== f.id), nyRad()], state.holdings, valutor.kurser)
          .filter((k) => k.id === f.kontoId || (overforing && k.id === f.tillKontoId))
          .map((k) => cashtext(k, konton.find((x) => x.id === k.id)!, efterSaldot(f, k)))
      : [];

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
      {foljd.map((t) => (
        <p key={t} className="mt-4 text-[13px] leading-relaxed text-[var(--ink-2)]">
          {t}
        </p>
      ))}
      {sparade > 0 && (
        <p role="status" className="mt-4 text-[13px] text-[var(--accent)]">
          {sparade === 1 ? 'Raden är sparad.' : `${sparade} rader är sparade.`} Välj dag för nästa.
        </p>
      )}
      <Hinder text={hinder} />
      {misslyckades && <SparFel />}
      {!rad && (
        <Button
          rounded
          outline
          className="mt-4"
          onClick={() => void spara(true)}
          disabled={hinder !== null || sparar}
        >
          Spara och lägg in en till
        </Button>
      )}
      <div className="mt-3 flex gap-2">
        <Button rounded outline onClick={onClose} className="flex-1">
          {sparade > 0 ? 'Klar' : 'Avbryt'}
        </Button>
        <Button
          rounded
          onClick={() => void spara(false)}
          disabled={hinder !== null || sparar}
          className="btn-tron flex-[2]"
        >
          {sparar ? 'Sparar…' : 'Spara'}
        </Button>
      </div>
    </div>
  );
}

/** Vad raden gör med cashen på kontot, i klartext innan man sparar. */
export function cashtext(efter: Konto, fore: Konto, raknas: boolean): string {
  if (!raknas) {
    return `Cashen på ${efter.namn} ändras inte: den skrevs in ${efter.saldoPer}, och det här är redan med i det beloppet.`;
  }
  if (efter.cash === undefined) {
    return `Då saknas insättningar på ${kr(efter.saknas!)} på ${efter.namn}. Lägg in dem, så räknas cashen ut.`;
  }
  if (fore.cash === undefined) return `Cash på ${efter.namn} blir ${kr(efter.cash)}.`;
  return `Cash på ${efter.namn}: ${kr(fore.cash)} blir ${kr(efter.cash)}.${
    efter.cash < 0 ? ' Under noll: en insättning eller försäljning saknas.' : ''
  }`;
}
