'use client';

import { Block, Button, Sheet } from 'konsta/react';
import { useState } from 'react';
import type { HoldingValuation, PortfolioSummary } from '@/lib/analytics';
import { KONTOTYP, kontotext, perKonto } from '@/lib/konton';
import { useStore } from '@/lib/store';
import { ACCOUNT_TYPES, type AccountType, type Bank, type CashFlow, type Konto } from '@/lib/types';
import { talTillText, tolkaTal } from '@/lib/tal';
import { kr, today } from '@/lib/utils';
import { Falt, Valj } from './falt';
import { Kassaflodeslista, type Utkast } from './Kassafloden';
import Sparande from './Sparande';
import { Hinder, RaderaKnapp, SparFel } from './sparning';
import { EmptyState, GlassCard, Row, SectionTitle, StatTile } from './ui';

/** Värdet i kontoväljaren medan ett nytt konto fylls i. Går inte att spara. */
export const NYTT_KONTO = 'nytt';
const NY_BANK = 'ny';

const lika = (a: string, b: string) =>
  a.trim().toLocaleLowerCase('sv') === b.trim().toLocaleLowerCase('sv');

/** Väljer konto, eller skapar ett på plats så att det man redan fyllt i ligger kvar. */
export function Kontoval({
  label,
  value,
  onChange,
  tomt = 'Välj konto',
}: {
  label: string;
  /** Kontots id, tomt, eller `NYTT_KONTO`. */
  value: string;
  onChange: (id: string) => void;
  tomt?: string;
}) {
  const { state } = useStore();
  return (
    <div>
      <Valj
        label={label}
        value={value}
        onChange={onChange}
        options={[
          ['', tomt],
          ...state.banker.flatMap((b) =>
            state.konton
              .filter((k) => k.bankId === b.id)
              .map((k): [string, string] => [k.id, `${b.namn} · ${k.namn}`]),
          ),
          [NYTT_KONTO, 'Nytt konto…'],
        ]}
      />
      {value === NYTT_KONTO && (
        <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.05] p-3">
          <Kontoformular onKlar={onChange} onAvbryt={() => onChange('')} />
        </div>
      )}
    </div>
  );
}

function Kontoformular({
  konto,
  bankId,
  onKlar,
  onAvbryt,
}: {
  /** Kontot som ändras. Utelämnat för ett nytt. */
  konto?: Konto;
  bankId?: string;
  onKlar: (id: string) => void;
  onAvbryt: () => void;
}) {
  const { state, saveBank, saveKonto } = useStore();
  // Id:n sätts en gång, så att ett nytt försök efter ett fel inte dubblerar.
  const [ids] = useState(() => ({ konto: konto?.id ?? crypto.randomUUID(), bank: crypto.randomUUID() }));
  const [bank, setBank] = useState(konto?.bankId ?? bankId ?? state.banker[0]?.id ?? NY_BANK);
  const [bankNamn, setBankNamn] = useState('');
  const [namn, setNamn] = useState(konto?.namn ?? '');
  const [typ, setTyp] = useState<AccountType>(konto?.typ ?? 'ISK');
  const [cash, setCash] = useState(konto?.cash !== undefined ? talTillText(konto.cash) : '');
  const [per, setPer] = useState(today());
  // Orört räknas cashen vidare som förut.
  const [andrad, setAndrad] = useState(false);
  /** Fältet visas först när någon vill rätta. Cashen räknas annars ut av sig själv. */
  const [rattar, setRattar] = useState(false);
  const saldo = cash.trim() === '' ? null : tolkaTal(cash);
  const [sparar, setSparar] = useState(false);
  const [misslyckades, setMisslyckades] = useState(false);

  const hinder =
    bank === NY_BANK && bankNamn.trim() === ''
      ? 'Fyll i bankens namn.'
      : bank === NY_BANK && state.banker.some((b) => b.id !== ids.bank && lika(b.namn, bankNamn))
        ? `${bankNamn.trim()} finns redan. Välj den i listan.`
        : namn.trim() === ''
          ? 'Fyll i kontots namn.'
          : state.konton.some((k) => k.id !== ids.konto && k.bankId === bank && lika(k.namn, namn))
            ? 'Banken har redan ett konto med det namnet.'
            : saldo === undefined
              ? 'Cashbeloppet går inte att läsa. Skriv det som 1 250 eller 1 250,50.'
              : !andrad
                ? null
              : saldo !== null && saldo < 0
                ? 'Cashbeloppet kan inte vara under noll.'
                : saldo !== null && (per === '' || per > today())
                  ? 'Välj vilken dag beloppet gällde, senast i dag.'
                  : null;

  async function spara() {
    setSparar(true);
    setMisslyckades(false);
    const nyBank = bank === NY_BANK;
    const ok =
      (!nyBank || (await saveBank({ id: ids.bank, namn: bankNamn.trim() }))) &&
      (await saveKonto({
        id: ids.konto,
        bankId: nyBank ? ids.bank : bank,
        namn: namn.trim(),
        typ,
        ...(andrad
          ? typeof saldo === 'number' && { saldo, saldoPer: per, saldoSatt: new Date().toISOString() }
          : { saldo: konto?.saldo, saldoPer: konto?.saldoPer, saldoSatt: konto?.saldoSatt }),
      }));
    setSparar(false);
    if (ok) onKlar(ids.konto);
    else setMisslyckades(true);
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Valj
          label="Bank"
          value={bank}
          onChange={setBank}
          options={[...state.banker.map((b): [string, string] => [b.id, b.namn]), [NY_BANK, 'Ny bank…']]}
        />
        <Valj
          label="Kontotyp"
          value={typ}
          onChange={(t) => setTyp(t as AccountType)}
          options={ACCOUNT_TYPES.map((t) => [t, KONTOTYP[t]])}
        />
        {bank === NY_BANK && (
          <div className="col-span-2">
            <Falt label="Bankens namn" value={bankNamn} onChange={setBankNamn} />
          </div>
        )}
        <div className="col-span-2">
          <Falt label="Kontots namn" value={namn} onChange={setNamn} placeholder="Långsiktigt sparande" />
        </div>
        {rattar ? (
          <div className={!andrad || cash.trim() === '' ? 'col-span-2' : ''}>
            <Falt
              label="Cash enligt banken, kr"
              value={cash}
              onChange={(v) => {
                setCash(v);
                setAndrad(true);
                // Ett nytt belopp gäller i dag tills något annat sägs.
                setPer(today());
              }}
              placeholder="Tomt: räknas ut"
              numerisk
            />
          </div>
        ) : (
          <div className="col-span-2">
            <p className="text-[13px] leading-relaxed text-[var(--ink-2)]">{cashforklaring(konto, andrad)}</p>
            <div className="flex flex-wrap gap-x-5 text-[13px] font-medium text-[var(--accent)]">
              <button type="button" className="min-h-11" onClick={() => setRattar(true)}>
                {konto ? 'Rätta mot banken' : 'Det finns redan pengar där'}
              </button>
              {konto?.saldo !== undefined && !andrad && (
                <button
                  type="button"
                  className="min-h-11"
                  onClick={() => {
                    setCash('');
                    setAndrad(true);
                  }}
                >
                  Räkna ut den i stället
                </button>
              )}
            </div>
          </div>
        )}
        {rattar && andrad && cash.trim() !== '' && <Falt label="Gäller per" value={per} onChange={setPer} typ="date" />}
      </div>
      <Knappar
        hinder={hinder}
        misslyckades={misslyckades}
        sparar={sparar}
        text={konto ? 'Spara konto' : 'Skapa konto'}
        onAvbryt={onAvbryt}
        onSpara={spara}
      />
    </>
  );
}

function Bankformular({ bank, onClose }: { bank: Bank | null; onClose: () => void }) {
  const { state, saveBank } = useStore();
  const [id] = useState(() => bank?.id ?? crypto.randomUUID());
  const [namn, setNamn] = useState(bank?.namn ?? '');
  const [sparar, setSparar] = useState(false);
  const [misslyckades, setMisslyckades] = useState(false);
  const hinder =
    namn.trim() === ''
      ? 'Fyll i bankens namn.'
      : state.banker.some((b) => b.id !== id && lika(b.namn, namn))
        ? 'Den banken finns redan.'
        : null;

  async function spara() {
    setSparar(true);
    setMisslyckades(false);
    const ok = await saveBank({ id, namn: namn.trim() });
    setSparar(false);
    if (ok) onClose();
    else setMisslyckades(true);
  }

  return (
    <>
      <Falt label="Bankens namn" value={namn} onChange={setNamn} />
      <Knappar
        hinder={hinder}
        misslyckades={misslyckades}
        sparar={sparar}
        text="Spara bank"
        onAvbryt={onClose}
        onSpara={spara}
      />
    </>
  );
}

function Knappar({
  hinder,
  misslyckades,
  sparar,
  text,
  onAvbryt,
  onSpara,
}: {
  hinder: string | null;
  misslyckades: boolean;
  sparar: boolean;
  text: string;
  onAvbryt: () => void;
  onSpara: () => Promise<void>;
}) {
  return (
    <>
      <Hinder text={hinder} />
      {misslyckades && <SparFel />}
      <div className="mt-4 flex gap-2">
        <Button rounded outline onClick={onAvbryt} className="flex-1">
          Avbryt
        </Button>
        <Button
          rounded
          onClick={() => void onSpara()}
          disabled={hinder !== null || sparar}
          className="btn-tron flex-[2]"
        >
          {sparar ? 'Sparar…' : text}
        </Button>
      </div>
    </>
  );
}

/** Vad arket visar. `null` på banken eller kontot betyder ett nytt. */
export type Kontoarksval = { bank: Bank | null } | { konto: Konto | null; bankId: string };

/** Ligger utanför varje Block, annars hamnar arket under tabbaren. */
export function Kontoark({ val, onClose }: { val: Kontoarksval | undefined; onClose: () => void }) {
  return (
    <Sheet opened={val !== undefined} onBackdropClick={onClose} className="max-h-[90vh] overflow-auto">
      {val && (
        <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto mb-4 h-1 w-9 rounded-full bg-white/25" />
          <h2 className="mb-4 text-[20px] font-semibold text-white">
            {'bank' in val ? (val.bank ? 'Ändra bank' : 'Ny bank') : val.konto ? 'Ändra konto' : 'Nytt konto'}
          </h2>
          {'bank' in val ? (
            <Bankformular bank={val.bank} onClose={onClose} />
          ) : (
            <Kontoformular
              konto={val.konto ?? undefined}
              bankId={val.bankId}
              onKlar={onClose}
              onAvbryt={onClose}
            />
          )}
        </div>
      )}
    </Sheet>
  );
}

/** Var cashen kommer ifrån, i klartext i formuläret. */
function cashforklaring(k: Konto | undefined, nollas: boolean): string {
  if (!k) return 'Cashen räknas ut av det du satt in, tagit ut, köpt och sålt.';
  if (nollas) return 'När du sparar tas det inskrivna beloppet bort, och cashen räknas ut av det du satt in, tagit ut, köpt och sålt.';
  if (k.cash === undefined) {
    return `Innehaven har kostat ${kr(k.saknas!)} mer än det som är insatt på kontot. Lägg in insättningarna, så räknas cashen ut.`;
  }
  const belopp = `Cash ${k.ungefar ? 'ungefär ' : ''}${kr(k.cash)}`;
  if (k.saldo !== undefined) return `${belopp}, räknat från ${kr(k.saldo)} som skrevs in ${k.saldoPer}.`;
  return `${belopp}, uträknat av det du satt in, tagit ut, köpt och sålt.${
    k.ungefar ? ' Köp i utländsk valuta är räknade på dagens växelkurs.' : ''
  }`;
}

/** Skriver ut om beloppet är uträknat eller utgår från en rättning. */
function cashrad(k: Konto): string {
  if (k.cash === undefined) return `insättningar på ${kr(k.saknas!)} saknas`;
  if (k.saldo === undefined) return `cash ${k.ungefar ? 'ca ' : ''}${kr(k.cash)}`;
  if (k.cash === k.saldo) return `cash ${kr(k.cash)} per ${k.saldoPer}`;
  return `cash ${kr(k.cash)}, räknat från ${kr(k.saldo)} ${k.saldoPer}`;
}

export function Kontovy({
  valuations,
  summary,
  onOppna,
  onFlode,
}: {
  valuations: HoldingValuation[];
  summary: PortfolioSummary;
  onOppna: (val: Kontoarksval) => void;
  onFlode: (c: CashFlow | Utkast | null) => void;
}) {
  const { state, removeBank, removeKonto, setHoldingKonto } = useStore();
  const { banker, konton } = state;
  const lage = perKonto(konton, valuations, state.cashflows);
  const medCash = (k: Konto) => lage.get(k.id)!.varde + (k.cash ?? 0);
  const utan = valuations.filter((v) => !lage.has(v.holding.kontoId ?? ''));

  return (
    <Block className="!mt-0 space-y-0">
      <SectionTitle
        action={
          <button
            type="button"
            onClick={() => onOppna({ bank: null })}
            className="text-[13px] font-medium text-[var(--accent)]"
          >
            Ny bank
          </button>
        }
      >
        Banker och konton
      </SectionTitle>
      {banker.length === 0 && (
        <EmptyState
          title="Inga banker än"
          body="Lägg till banken först och sedan kontona du har där. Därefter väljer du konto på varje innehav och insättning."
          action={
            <Button rounded onClick={() => onOppna({ bank: null })} className="btn-tron mt-2">
              Lägg till första banken
            </Button>
          }
        />
      )}
      <div className="space-y-3">
        {banker.map((b) => {
          const egna = konton.filter((k) => k.bankId === b.id);
          const varde = egna.reduce((a, k) => a + medCash(k), 0);
          return (
            <GlassCard key={b.id} className="!p-0 overflow-hidden">
              <div className="flex items-center border-b-[0.5px] border-[var(--hair)]">
                <div className="min-w-0 flex-1">
                  <Row
                    onClick={() => onOppna({ bank: b })}
                    label={<span className="font-semibold">{b.namn}</span>}
                    value={varde > 0 ? kr(varde) : ''}
                  />
                </div>
                <RaderaKnapp
                  etikett={`Ta bort banken ${b.namn}`}
                  fraga={
                    egna.length === 0
                      ? `${b.namn} försvinner.`
                      : `${b.namn} och ${egna.length === 1 ? 'dess konto' : `dess ${egna.length} konton`} försvinner, med sin cash. Innehav och insättningar ligger kvar, men utan konto.`
                  }
                  onRadera={() => removeBank(b.id)}
                />
              </div>
              {egna.length > 0 && (
                <ul className="divide-y divide-[var(--hair)]">
                  {egna.map((k) => {
                    const l = lage.get(k.id)!;
                    return (
                      <li key={k.id} className="flex items-center">
                        <div className="min-w-0 flex-1">
                          <Row
                            onClick={() => onOppna({ konto: k, bankId: b.id })}
                            label={k.namn}
                            sub={[
                              KONTOTYP[k.typ],
                              l.innehav > 0 && `${l.innehav} innehav`,
                              cashrad(k),
                              l.harFloden && `insatt netto ${kr(l.netto)}`,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                            value={l.innehav > 0 || k.cash !== undefined ? kr(medCash(k)) : '–'}
                          />
                        </div>
                        <RaderaKnapp
                          etikett={`Ta bort kontot ${k.namn}`}
                          fraga={`Kontot ${k.namn} försvinner${k.cash ? `, med ${kr(k.cash)} i cash` : ''}. Innehav och insättningar ligger kvar, men utan konto.`}
                          onRadera={() => removeKonto(k.id)}
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
              <button
                type="button"
                onClick={() => onOppna({ konto: null, bankId: b.id })}
                className="w-full border-t-[0.5px] border-[var(--hair)] py-3 text-[14px] font-medium text-[var(--accent)]"
              >
                Nytt konto hos {b.namn}
              </button>
            </GlassCard>
          );
        })}
      </div>
      {konton.length > 0 && (
        <p className="px-1 pt-3 text-[12px] leading-relaxed text-[var(--ink-3)]">
          Beloppet är innehaven plus cashen. Cashen räknas ut: insatt och sålt, minus uttaget och det
          innehaven kostat. Stämmer den inte med banken trycker du på kontot och rättar den.
        </p>
      )}

      {konton.length > 0 && utan.length > 0 && (
        <>
          <SectionTitle>Innehav utan konto</SectionTitle>
          <GlassCard className="space-y-4">
            {utan.map((v) => (
              <Valj
                key={v.holding.id}
                label={`${v.holding.name} · ${kr(v.marketValue)}`}
                value=""
                onChange={(id) => void setHoldingKonto(v.holding.id, id)}
                options={[
                  ['', kontotext(v.holding, banker, konton)],
                  ...banker.flatMap((b) =>
                    konton
                      .filter((k) => k.bankId === b.id)
                      .map((k): [string, string] => [k.id, `${b.namn} · ${k.namn}`]),
                  ),
                ]}
              />
            ))}
          </GlassCard>
        </>
      )}

      <Sparande summary={summary} onFlode={onFlode} />
      <Kassaflodeslista onOppna={onFlode} />
      <div className="mt-3 grid grid-cols-2 gap-3">
        <StatTile label="Insatt" value={kr(summary.deposited)} />
        <StatTile label="Uttaget" value={kr(summary.withdrawn)} />
        <StatTile label="Utdelningar" value={kr(summary.dividends)} tone="up" />
        <StatTile label="Avgifter" value={kr(summary.fees)} tone="down" />
        {summary.realized !== 0 && (
          <StatTile label="Vinst på sålt" value={kr(summary.realized)} tone={summary.realized > 0 ? 'up' : 'down'} />
        )}
        {summary.interest > 0 && <StatTile label="Ränta" value={kr(summary.interest)} tone="up" />}
        {summary.tax > 0 && <StatTile label="Skatt" value={kr(summary.tax)} tone="down" />}
      </div>
    </Block>
  );
}
