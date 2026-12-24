'use client';

import { Button, Sheet } from 'konsta/react';
import { useState } from 'react';
import { toSek } from '@/lib/analytics';
import { efterSaldot, kontonamn, medCash } from '@/lib/konton';
import { useStore } from '@/lib/store';
import { talTillText, tolkaTal } from '@/lib/tal';
import type { CashFlow, Handel, Holding } from '@/lib/types';
import { kr, num, today } from '@/lib/utils';
import { Falt } from './falt';
import { cashtext } from './Kassafloden';
import { Kontoval, NYTT_KONTO } from './Konton';
import { Hinder, SparFel } from './sparning';

export interface Handelsval {
  typ: Handel['type'];
  holding: Holding;
}

/** Ligger utanför varje Block, annars hamnar arket under tabbaren. */
export function Handelsark({ val, onClose }: { val: Handelsval | undefined; onClose: () => void }) {
  return (
    <Sheet opened={val !== undefined} onBackdropClick={onClose} className="max-h-[90vh] overflow-auto">
      {val && <Formular key={`${val.typ}-${val.holding.id}`} {...val} onClose={onClose} />}
    </Sheet>
  );
}

const andelar = (n: number) => num(n, n % 1 ? 2 : 0);

function Formular({ typ, holding: h, onClose }: Handelsval & { onClose: () => void }) {
  const { state, valutor, bokforHandel } = useStore();
  const { konton, banker, cashflows } = state;
  const vaxelkurs = toSek(1, h.currency, valutor.kurser);
  const kop = typ === 'kop';

  // Id:t sätts en gång: ett nytt försök efter ett avbrott bokför inte två köp.
  const [id] = useState(() => crypto.randomUUID());
  const [skapad] = useState(() => new Date().toISOString());
  const [belopp, setBelopp] = useState('');
  const [antal, setAntal] = useState('');
  /** Antalet räknas fram ur beloppet tills någon skriver det. */
  const [egetAntal, setEgetAntal] = useState(false);
  const [dag, setDag] = useState(today());
  const fast = konton.find((k) => k.id === h.kontoId);
  const [valt, setValt] = useState(konton.length === 1 ? konton[0].id : '');
  const [sparar, setSparar] = useState(false);
  const [misslyckades, setMisslyckades] = useState(false);

  const kontoId = fast?.id ?? valt;
  const kronor = tolkaTal(belopp);
  const st = tolkaTal(antal);

  const hinder =
    belopp.trim() === ''
      ? 'Fyll i beloppet i kronor.'
      : kronor === undefined || kronor <= 0
        ? `Beloppet "${belopp}" går inte att tolka. Skriv till exempel 5 000.`
        : antal.trim() === ''
          ? 'Fyll i antalet. Det står på avräkningsnotan.'
          : st === undefined || st <= 0
            ? `Antalet "${antal}" går inte att tolka. Skriv till exempel 12,5.`
            : !kop && st > h.quantity
              ? `Du har bara ${talTillText(h.quantity)} att sälja.`
              : !dag || dag > today()
                ? 'Välj dag, senast i dag.'
                : kontoId === NYTT_KONTO
                  ? 'Skapa kontot först, eller välj ett som finns.'
                  : kontoId === ''
                    ? 'Välj konto.'
                    : null;

  function skrivBelopp(v: string) {
    setBelopp(v);
    const b = tolkaTal(v);
    if (egetAntal || !h.lastPrice) return;
    setAntal(b && b > 0 ? talTillText(Math.round((b / vaxelkurs / h.lastPrice) * 10_000) / 10_000) : '');
  }

  function saljAllt() {
    setEgetAntal(true);
    setAntal(talTillText(h.quantity));
    if (h.lastPrice) setBelopp(talTillText(Math.round(h.quantity * h.lastPrice * vaxelkurs)));
  }

  async function spara() {
    setSparar(true);
    setMisslyckades(false);
    const ok = await bokforHandel({
      id,
      skapad,
      date: dag,
      type: typ,
      amount: kronor!,
      antal: st!,
      account: konton.find((k) => k.id === kontoId)!.typ,
      kontoId,
      holdingId: h.id,
      vaxelkurs,
    });
    setSparar(false);
    if (ok) onClose();
    else setMisslyckades(true);
  }

  let foljd: string[] = [];
  if (hinder === null) {
    const rad: CashFlow = { id, skapad, date: dag, type: typ, amount: kronor!, account: 'ANNAT', kontoId };
    const fore = konton.find((k) => k.id === kontoId)!;
    const efter = medCash([fore], [...cashflows, rad], state.holdings, valutor.kurser)[0];
    const kvar = kop ? h.quantity + st! : h.quantity - st!;
    const kostnad = st! * h.avgCost * vaxelkurs;
    foljd = [
      kop
        ? `Innehavet går från ${andelar(h.quantity)} till ${andelar(kvar)} andelar, med GAV ${num(
            (h.quantity * h.avgCost + kronor! / vaxelkurs) / kvar,
            2,
          )} ${h.currency}.`
        : `${kvar === 0 ? 'Hela innehavet säljs' : `${andelar(kvar)} andelar blir kvar`}, med ${
            kronor! < kostnad ? 'förlusten' : 'vinsten'
          } ${kr(Math.abs(kronor! - kostnad))}.`,
      cashtext(efter, fore, efterSaldot(rad, fore)),
    ];
  }

  return (
    <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto mb-4 h-1 w-9 rounded-full bg-white/25" />
      <h2 className="text-[20px] font-semibold text-white">
        {kop ? 'Köp' : 'Sälj'} {h.name}
      </h2>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Falt label="Belopp, kr" numerisk value={belopp} onChange={skrivBelopp} placeholder="0" />
        <Falt
          label="Antal"
          numerisk
          value={antal}
          onChange={(v) => {
            setAntal(v);
            setEgetAntal(v.trim() !== '');
          }}
          placeholder="0"
        />
        <div className="col-span-2">
          <Falt label="Datum" typ="date" value={dag} onChange={setDag} />
        </div>
      </div>
      <p className="mt-3 text-[12px] leading-relaxed text-[var(--ink-3)]">
        {kop ? 'Beloppet med courtage.' : 'Det du fick ut, efter courtage.'}
        {!egetAntal && h.lastPrice
          ? ` Antalet är räknat på kursen ${num(h.lastPrice, 2)} ${h.currency}. Ändra det till det som står på notan.`
          : ''}
        {h.currency !== 'SEK' && ` GAV räknas om från kronor med ${num(vaxelkurs, 2)} kr per ${h.currency}.`}
      </p>
      {!kop && (
        <button type="button" onClick={saljAllt} className="mt-2 py-1 text-[14px] font-medium text-[var(--accent)]">
          Sälj allt
        </button>
      )}
      <div className="mt-3">
        {fast ? (
          <p className="text-[13px] text-[var(--ink-2)]">Konto: {kontonamn(fast.id, banker, konton)}</p>
        ) : (
          <Kontoval label="Konto" value={valt} onChange={setValt} />
        )}
      </div>
      {foljd.map((t) => (
        <p key={t} className="mt-3 text-[13px] leading-relaxed text-[var(--ink-2)]">
          {t}
        </p>
      ))}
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
          {sparar ? 'Sparar…' : kop ? 'Bokför köpet' : 'Bokför försäljningen'}
        </Button>
      </div>
    </div>
  );
}
