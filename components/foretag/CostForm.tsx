'use client';

import { Button, Sheet } from 'konsta/react';
import { useState } from 'react';
import { Hinder, SparFel } from '@/components/sparning';
import { arManad, bytFran } from '@/lib/fastakostnader';
import { COST_META } from '@/lib/foretag';
import { talTillText, tolkaTal } from '@/lib/tal';
import { COST_CATEGORIES, type CostCategory, type FixedCost } from '@/lib/types';
import { monthLabel, today } from '@/lib/utils';
import { Falt, Val } from './falt';

export default function CostForm({
  opened,
  initial,
  onClose,
  onSave,
}: {
  opened: boolean;
  initial?: FixedCost;
  onClose: () => void;
  onSave: (rader: FixedCost[]) => Promise<boolean>;
}) {
  const [aterkommer, setAterkommer] = useState(initial?.aterkommer ?? true);
  const [valdManad, setManad] = useState<string | null>(initial?.manad ?? null);
  const manad = valdManad ?? today().slice(0, 7);
  const [slutar, setSlutar] = useState(initial?.slutar ?? '');
  const [kategori, setKategori] = useState<CostCategory>(initial?.kategori ?? 'lokal');
  const [belopp, setBelopp] = useState(initial ? talTillText(initial.belopp) : '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [rattelse, setRattelse] = useState(false);
  const [valdFran, setFran] = useState<string | null>(null);

  const [sparar, setSparar] = useState(false);
  const [misslyckades, setMisslyckades] = useState(false);

  const b = tolkaTal(belopp) ?? 0;

  // Ett nytt belopp på en löpande kostnad är tvetydigt: höjd hyra, eller
  // felskrivet från början? Bara användaren vet, så vi frågar.
  const nyttBelopp = !!initial?.aterkommer && aterkommer && b > 0 && b !== initial.belopp;
  const nu = today().slice(0, 7);
  const fran = valdFran ?? nu;
  const byter = nyttBelopp && !rattelse;

  const hinder = !arManad(manad)
    ? 'Välj månad, till exempel 2026-01.'
    : aterkommer && slutar !== '' && !arManad(slutar)
      ? 'Sista månaden går inte att tolka. Skriv till exempel 2026-12 eller lämna tomt.'
      : aterkommer && slutar !== '' && slutar < manad
        ? 'Sista månaden kan inte ligga före den första.'
        : belopp.trim() === ''
          ? 'Fyll i beloppet.'
          : b <= 0
            ? `Beloppet "${belopp}" går inte att spara. Skriv till exempel 12 500.`
            : byter && !arManad(fran)
              ? 'Välj från vilken månad det nya beloppet gäller.'
              : byter && fran <= manad
                ? `Kostnaden börjar ${monthLabel(manad)}. Välj en senare månad för det nya beloppet, eller "Alla månader".`
                : byter && slutar !== '' && fran > slutar
                  ? 'Det nya beloppet börjar gälla efter den sista månaden.'
                  : null;

  async function spara() {
    setSparar(true);
    setMisslyckades(false);
    const rad: FixedCost = {
      id: initial?.id ?? crypto.randomUUID(),
      // Tomt companyId → butiken fyller i det aktiva bolaget.
      companyId: initial?.companyId ?? '',
      manad,
      aterkommer,
      slutar: aterkommer && slutar !== '' ? slutar : undefined,
      kategori,
      belopp: b,
      note: note.trim() || undefined,
      createdAt: initial?.createdAt ?? new Date().toISOString(),
    };
    const ok = await onSave(
      byter && initial ? bytFran(initial, rad, fran, crypto.randomUUID()) : [rad],
    );
    setSparar(false);
    setMisslyckades(!ok);
  }

  return (
    <Sheet opened={opened} onBackdropClick={onClose} className="max-h-[88vh] overflow-auto pb-safe">
      <div className="p-4">
        <div className="mx-auto mb-4 h-1 w-9 rounded-full bg-white/25" />
        <h2 className="text-[20px] font-semibold text-white">
          {initial ? 'Ändra fast kostnad' : 'Fast kostnad'}
        </h2>
        <p className="mt-1 text-[13px] leading-relaxed text-[var(--ink-2)]">
          Kostnader som löper oavsett om något säljs. De dras av på resultatraden, inte från
          täckningsbidraget.
        </p>

        <div className="mt-4 flex flex-col gap-3">
          <Val
            label="Löper"
            value={aterkommer}
            onChange={setAterkommer}
            options={[
              [true, 'Varje månad'],
              [false, 'Bara en månad'],
            ]}
          />

          <div className="grid grid-cols-2 gap-3">
            <Falt
              label={aterkommer ? 'Från och med' : 'Månad'}
              value={manad}
              onChange={setManad}
              typ="month"
            />
            {aterkommer && (
              <Falt label="Sista månad (valfri)" value={slutar} onChange={setSlutar} typ="month" />
            )}
          </div>

          <Val
            label="Kategori"
            value={kategori}
            onChange={setKategori}
            options={COST_CATEGORIES.map((c) => [c, COST_META[c]] as const)}
          />

          <Falt
            label={aterkommer ? 'Belopp per månad' : 'Belopp'}
            value={belopp}
            onChange={setBelopp}
            numerisk
            placeholder="0"
          />

          {nyttBelopp && (
            <div className="well flex flex-col gap-3 px-4 py-3">
              <Val
                label="Det nya beloppet gäller"
                value={rattelse}
                onChange={setRattelse}
                options={[
                  [false, 'Från en viss månad'],
                  [true, 'Alla månader'],
                ]}
              />
              {rattelse ? (
                <p className="text-[12px] leading-relaxed text-[var(--ink-3)]">
                  Tidigare månaders resultat räknas om. Välj det här om beloppet var fel från början.
                </p>
              ) : (
                <Falt label="Nytt belopp från" value={fran} onChange={setFran} typ="month" />
              )}
            </div>
          )}

          <Falt label="Anteckning" value={note} onChange={setNote} placeholder="valfritt" />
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
