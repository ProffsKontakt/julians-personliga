'use client';

import { Button, Sheet } from 'konsta/react';
import { useState } from 'react';
import { Hinder, SparFel } from '@/components/sparning';
import { arManad } from '@/lib/fastakostnader';
import { talTillText, tolkaTal } from '@/lib/tal';
import type { Mal } from '@/lib/types';
import { Falt } from './falt';

export default function MalForm({
  opened,
  initial,
  bolag,
  upptagna,
  onClose,
  onSave,
}: {
  opened: boolean;
  initial?: Mal;
  bolag: string;
  /** Namnen på bolagets andra mål. */
  upptagna: string[];
  onClose: () => void;
  onSave: (mal: Mal) => Promise<boolean>;
}) {
  const [namn, setNamn] = useState(initial?.namn ?? '');
  const [start, setStart] = useState(initial?.start ?? '');
  const [slut, setSlut] = useState(initial?.slut ?? '');
  const [ordervarde, setOrdervarde] = useState(initial ? talTillText(initial.ordervarde) : '');
  const [marginal, setMarginal] = useState(
    initial?.marginal !== undefined ? talTillText(initial.marginal) : '',
  );
  const [sparar, setSparar] = useState(false);
  const [misslyckades, setMisslyckades] = useState(false);

  const o = tolkaTal(ordervarde);
  const m = tolkaTal(marginal);

  const hinder = namn.trim() === ''
    ? 'Ge målet ett namn, till exempel räkenskapsåret.'
    : upptagna.includes(namn.trim())
      ? 'Det finns redan ett mål med det namnet.'
      : !arManad(start) || !arManad(slut)
        ? 'Välj första och sista månaden.'
        : slut < start
          ? 'Sista månaden kan inte ligga före den första.'
          : ordervarde.trim() === ''
            ? 'Fyll i ordervärdet.'
            : !o || o <= 0
              ? `Ordervärdet "${ordervarde}" går inte att spara. Skriv till exempel 12 000 000.`
              : marginal.trim() !== '' && (m === undefined || m <= 0 || m >= 100)
                ? 'Marginalen ska vara ett tal mellan 0 och 100, eller tom.'
                : null;

  async function spara() {
    setSparar(true);
    setMisslyckades(false);
    const ok = await onSave({
      id: initial?.id ?? crypto.randomUUID(),
      companyId: initial?.companyId ?? bolag,
      namn: namn.trim(),
      start,
      slut,
      ordervarde: o!,
      marginal: m,
    });
    setSparar(false);
    setMisslyckades(!ok);
  }

  return (
    <Sheet opened={opened} onBackdropClick={onClose} className="max-h-[88vh] overflow-auto pb-safe">
      <div className="p-4">
        <div className="mx-auto mb-4 h-1 w-9 rounded-full bg-white/25" />
        <h2 className="text-[20px] font-semibold text-white">{initial ? 'Ändra mål' : 'Nytt mål'}</h2>

        <div className="mt-4 flex flex-col gap-3">
          <Falt label="Namn" value={namn} onChange={setNamn} placeholder="Räkenskapsåret" />
          <div className="grid grid-cols-2 gap-3">
            <Falt label="Första månaden" value={start} onChange={setStart} typ="month" />
            <Falt label="Sista månaden" value={slut} onChange={setSlut} typ="month" />
          </div>
          <Falt label="Ordervärde, exkl. moms" value={ordervarde} onChange={setOrdervarde} numerisk placeholder="0" />
          <Falt
            label="Resultatmarginal i procent (valfri)"
            value={marginal}
            onChange={setMarginal}
            numerisk
            placeholder="0"
          />
          <p className="text-[12px] leading-relaxed text-[var(--ink-3)]">
            Marginalen är det som blir kvar av ordervärdet när rörliga och fasta kostnader är
            betalda, före skatt.
          </p>
        </div>

        <Hinder text={hinder} />
        {misslyckades && <SparFel />}

        <div className="sticky bottom-0 -mx-4 mt-5 flex gap-2 border-t-[0.5px] border-[var(--hair)] px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sheet-footer">
          <Button rounded outline onClick={onClose} className="flex-1">
            Avbryt
          </Button>
          <Button
            rounded
            disabled={hinder !== null || sparar}
            className="btn-tron flex-[2]"
            onClick={() => void spara()}
          >
            {sparar ? 'Sparar…' : 'Spara'}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
