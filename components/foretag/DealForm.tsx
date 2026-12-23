'use client';

import { Button, Sheet } from 'konsta/react';
import { useState } from 'react';
import { Hinder, SparFel } from '@/components/sparning';
import { Chip } from '@/components/ui';
import { STATUS_META } from '@/lib/foretag';
import { talTillText, tolkaTal } from '@/lib/tal';
import { DEAL_STATUSES, type Deal, type DealStatus } from '@/lib/types';
import { kr, today, uid } from '@/lib/utils';
import { Falt } from './falt';

/** Handskrivna affärer. Hubbens går inte att ändra och öppnas bara i kundkortet. */
export default function DealForm({
  opened,
  initial,
  onClose,
  onSave,
}: {
  opened: boolean;
  initial?: Deal;
  onClose: () => void;
  onSave: (d: Deal) => Promise<boolean>;
}) {
  const [kund, setKund] = useState(initial?.kund ?? '');
  const [titel, setTitel] = useState(initial?.titel ?? '');
  const [status, setStatus] = useState<DealStatus>(initial?.status ?? 'offert');
  const [varde, setVarde] = useState(initial ? talTillText(initial.varde) : '');
  const [kostnad, setKostnad] = useState(initial ? talTillText(initial.rorligKostnad) : '');
  const [sannolikhet, setSannolikhet] = useState(
    typeof initial?.sannolikhet === 'number' ? String(initial.sannolikhet) : '',
  );
  // Null = orört. Dagens datum räknas ut vid visning, för formuläret ligger
  // monterat så länge appen är öppen och skulle annars minnas gårdagen.
  const [valdOppnad, setOppnad] = useState<string | null>(initial?.oppnad ?? null);
  const [valdStangd, setStangd] = useState<string | null>(initial?.stangd ?? null);
  const oppnad = valdOppnad ?? today();
  const stangd = valdStangd ?? today();
  const [kalla, setKalla] = useState(initial?.kalla ?? '');

  const avgjord = !STATUS_META[status].oppen;
  const [sparar, setSparar] = useState(false);
  const [misslyckades, setMisslyckades] = useState(false);

  const tolkatVarde = tolkaTal(varde);
  const tolkadKostnad = kostnad.trim() === '' ? 0 : tolkaTal(kostnad);
  const chans = sannolikhet.trim() === '' ? undefined : tolkaTal(sannolikhet);
  const v = tolkatVarde ?? 0;
  const k = tolkadKostnad ?? 0;
  const bidrag = v - k;
  const grad = v > 0 ? (bidrag / v) * 100 : undefined;

  // Första skälet till att det inte går att spara, i den ordning fälten står.
  const hinder =
    kund.trim() === ''
      ? 'Fyll i kund.'
      : titel.trim() === ''
        ? 'Fyll i vad affären gäller.'
        : varde.trim() === ''
          ? 'Fyll i värdet.'
          : tolkatVarde === undefined
            ? `Värdet "${varde}" går inte att tolka. Skriv till exempel 120 000 eller 1250,50.`
            : tolkatVarde <= 0
              ? 'Värdet måste vara större än noll.'
              : tolkadKostnad === undefined || tolkadKostnad < 0
                ? `Kostnaden "${kostnad}" går inte att tolka. Skriv till exempel 45 000.`
                : sannolikhet.trim() !== '' &&
                    (chans === undefined || !Number.isInteger(chans) || chans < 0 || chans > 100)
                  ? 'Sannolikheten ska vara ett heltal mellan 0 och 100.'
                  : oppnad === ''
                    ? 'Fyll i när affären öppnades.'
                    : avgjord && (stangd === '' || stangd < oppnad)
                      ? 'Stängningsdatumet måste vara samma dag som öppningen eller senare.'
                      : null;
  const giltig = hinder === null;

  async function spara() {
    setSparar(true);
    setMisslyckades(false);
    const ok = await onSave({
      id: initial?.id ?? uid('d'),
      // Tomt companyId → butiken fyller i det aktiva bolaget.
      companyId: initial?.companyId ?? '',
      ursprung: 'manuell',
      kund: kund.trim(),
      titel: titel.trim(),
      status,
      varde: v,
      rorligKostnad: k,
      sannolikhet: chans,
      oppnad,
      // Databasen kräver att stängningsdatum följer status — skicka aldrig
      // ett datum för en affär som fortfarande är öppen.
      stangd: avgjord ? stangd : undefined,
      kalla: kalla.trim() || undefined,
      note: initial?.note,
      createdAt: initial?.createdAt ?? new Date().toISOString(),
    });
    setSparar(false);
    setMisslyckades(!ok);
  }

  return (
    <Sheet opened={opened} onBackdropClick={onClose} className="max-h-[92vh] overflow-auto pb-safe">
      <div className="p-4">
        <div className="mx-auto mb-4 h-1 w-9 rounded-full bg-white/25" />
        <h2 className="text-[20px] font-semibold text-white">
          {initial ? 'Ändra affär' : 'Ny affär'}
        </h2>

        <div className="mt-4 flex flex-col gap-3">
          <Falt label="Kund" value={kund} onChange={setKund} placeholder="Bostadsrättsförening X" />
          <Falt
            label="Vad"
            value={titel}
            onChange={setTitel}
            placeholder="Laddstolpar, 12 platser"
          />

          <div>
            <span className="micro">Status</span>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {DEAL_STATUSES.map((s) => (
                <button key={s} onClick={() => setStatus(s)} type="button">
                  <Chip color={status === s ? 'var(--accent)' : 'var(--ink-3)'}>
                    {STATUS_META[s].label}
                  </Chip>
                </button>
              ))}
            </div>
            <p className="mt-2 text-[12px] text-[var(--ink-3)]">{STATUS_META[status].hint}</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Falt
              label="Värde (ex moms)"
              value={varde}
              onChange={setVarde}
              numerisk
              placeholder="0"
            />
            <Falt
              label="Rörlig kostnad"
              value={kostnad}
              onChange={setKostnad}
              numerisk
              placeholder="0"
            />
          </div>

          {v > 0 && (
            <div className="well flex items-baseline justify-between px-4 py-3">
              <span className="text-[13px] text-[var(--ink-2)]">Täckningsbidrag</span>
              <span className="tnum text-[15px] font-semibold text-white">
                {kr(bidrag)}
                {grad !== undefined && (
                  <span className="ml-2 text-[13px] font-normal text-[var(--ink-2)]">
                    {grad.toFixed(0)} %
                  </span>
                )}
              </span>
            </div>
          )}

          {k > v && v > 0 && (
            <p className="text-[12px] leading-relaxed text-[#ff6b4a]">
              Den rörliga kostnaden är högre än värdet. Går affären verkligen med förlust, lägg in
              den — men kolla siffrorna först.
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Falt label="Öppnad" value={oppnad} onChange={setOppnad} typ="date" />
            {avgjord && <Falt label="Stängd" value={stangd} onChange={setStangd} typ="date" />}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Falt
              label="Sannolikhet %"
              value={sannolikhet}
              onChange={setSannolikhet}
              numerisk
              placeholder="lämna tom"
            />
            <Falt label="Källa" value={kalla} onChange={setKalla} placeholder="rekommendation" />
          </div>

          {!avgjord && sannolikhet.trim() === '' && (
            <p className="text-[12px] leading-relaxed text-[var(--ink-3)]">
              Utan sannolikhet räknas affären in i pipelinen men inte i den viktade siffran. Det är
              med flit — en gissad procentsats ser mer komplett ut och är mindre sann.
            </p>
          )}
        </div>

        <Hinder text={hinder} />
        {misslyckades && <SparFel />}

        <div className="sticky bottom-0 -mx-4 mt-5 flex gap-2 border-t-[0.5px] border-[var(--hair)] px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sheet-footer">
          <Button rounded outline onClick={onClose} className="flex-1">
            Avbryt
          </Button>
          <Button rounded onClick={() => void spara()} disabled={!giltig || sparar} className="btn-tron flex-[2]">
            {sparar ? 'Sparar…' : 'Spara'}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
