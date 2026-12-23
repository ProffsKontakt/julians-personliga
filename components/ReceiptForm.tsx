'use client';

import { Button } from 'konsta/react';
import { useEffect, useState } from 'react';
import { CATEGORY_META, meta } from '@/lib/food';
import {
  hinder as kvittoHinder,
  radHinder,
  radsumma,
  tillKvitto,
  tomRad,
  type Kvittoutkast,
  type Radutkast,
} from '@/lib/kvittoutkast';
import { useStore } from '@/lib/store';
import { talTillText, tolkaTal } from '@/lib/tal';
import { FOOD_CATEGORIES, UNITS, type FoodCategory, type Receipt, type Unit } from '@/lib/types';
import { kr, num } from '@/lib/utils';
import { IconPlus, IconTrash, IconWarning } from './icons';
import { Hinder, SparFel } from './sparning';

/** Under den här säkerheten ber vi en människa titta. */
export const OSAKER = 0.6;

/**
 * Ett kvitto, oavsett var det kommer ifrån: nyss tolkat, inskrivet för hand
 * eller redan sparat. Samma formulär, så att allt som går att läsa in också
 * går att rätta.
 */
export function ReceiptForm({
  rubrik,
  start,
  avbryt,
  onClose,
  onSave,
}: {
  rubrik: string;
  start: Kvittoutkast;
  /** Texten på knappen som stänger utan att spara. */
  avbryt: string;
  onClose: () => void;
  onSave: (r: Receipt) => Promise<boolean>;
}) {
  const [k, setK] = useState(start);
  const [oppen, setOppen] = useState<string | null>(null);
  const [sparar, setSparar] = useState(false);
  const [misslyckades, setMisslyckades] = useState(false);

  const hinder = kvittoHinder(k);
  const summa = radsumma(k.rader);
  const total = tolkaTal(k.total);
  const avvikelse = total === undefined ? 0 : Math.abs(summa - total);

  const andraRad = (id: string, nytt: Partial<Radutkast>) =>
    setK((f) => ({ ...f, rader: f.rader.map((r) => (r.id === id ? { ...r, ...nytt } : r)) }));

  function nyRad() {
    const rad = tomRad(crypto.randomUUID());
    setK((f) => ({ ...f, rader: [...f.rader, rad] }));
    setOppen(rad.id);
  }

  async function spara() {
    setSparar(true);
    setMisslyckades(false);
    const ok = await onSave(tillKvitto(k));
    setSparar(false);
    setMisslyckades(!ok);
  }

  return (
    <div className="p-4">
      <div className="mx-auto mb-4 h-1 w-9 rounded-full bg-white/25" />
      <h2 className="text-[20px] font-semibold text-white">{rubrik}</h2>

      <div className="mt-4 flex flex-col gap-3">
        <Falt
          label="Butik"
          value={k.store}
          onChange={(store) => setK({ ...k, store })}
          placeholder="ICA Maxi Högsbo"
        />
        <div className="grid grid-cols-2 gap-3">
          <Falt
            label="Datum"
            typ="date"
            value={k.purchasedAt}
            onChange={(purchasedAt) => setK({ ...k, purchasedAt })}
          />
          <Falt
            label="Totalt, kr"
            numerisk
            value={k.total}
            onChange={(t) => setK({ ...k, total: t })}
            placeholder="0"
          />
        </div>
        {k.total.trim() === '' && summa > 0 && (
          <button
            type="button"
            onClick={() => setK({ ...k, total: talTillText(summa) })}
            className="self-start text-[14px] font-medium text-[var(--accent)]"
          >
            Använd radernas summa, {kr(summa, true)}
          </button>
        )}
      </div>

      {k.imageKey && <Kvittobild path={k.imageKey} />}

      {avvikelse > 1 && k.rader.length > 0 && (
        <div className="mt-3 flex items-start gap-2 rounded-2xl border border-[#ff6b4a]/30 bg-[#ff6b4a]/10 p-3">
          <IconWarning className="w-5 h-5 shrink-0 text-[#ff6b4a]" />
          <p className="text-[13px] leading-relaxed text-white/80">
            Raderna summerar till {kr(summa, true)} men totalen är {kr(total ?? 0, true)}. Skillnad{' '}
            {kr(avvikelse, true)}. Rätta en rad eller lägg till den som saknas.
          </p>
        </div>
      )}
      {k.note && <p className="mt-3 text-[13px] leading-relaxed text-[var(--ink-2)]">{k.note}</p>}

      <p className="micro mt-5">{k.rader.length} varor</p>
      <ul className="mt-1 divide-y divide-[var(--hair)]">
        {k.rader.map((r) => (
          <li key={r.id}>
            {oppen === r.id ? (
              <Radform
                rad={r}
                onChange={(nytt) => andraRad(r.id, nytt)}
                onKlar={() => {
                  // Öppnad och godkänd av en människa: inte längre osäker.
                  andraRad(r.id, { confidence: undefined });
                  setOppen(null);
                }}
                onTaBort={() => {
                  setK((f) => ({ ...f, rader: f.rader.filter((x) => x.id !== r.id) }));
                  setOppen(null);
                }}
              />
            ) : (
              <Radvisning rad={r} onClick={() => setOppen(r.id)} />
            )}
          </li>
        ))}
      </ul>

      <button
        type="button"
        onClick={nyRad}
        className="mt-3 flex items-center gap-1.5 py-1 text-[14px] font-medium text-[var(--accent)]"
      >
        <IconPlus className="w-4 h-4" /> Lägg till vara
      </button>
      {k.rader.length === 0 && (
        <p className="mt-1 text-[13px] leading-relaxed text-[var(--ink-3)]">
          Du kan spara bara totalen. Då räknas kvittot i summan, men inte i kategorierna.
        </p>
      )}

      {/* Skälet ligger i den fasta raden: annars syns en grå knapp utan förklaring. */}
      <div className="sheet-footer sticky bottom-0 -mx-4 mt-4 border-t-[0.5px] border-[var(--hair)] px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="[&>*]:mt-0 [&>*]:mb-2">
          <Hinder text={hinder} />
          {misslyckades && <SparFel />}
        </div>
        <div className="flex gap-2">
          <Button rounded outline onClick={onClose} className="flex-1">
            {avbryt}
          </Button>
          <Button
            rounded
            onClick={() => void spara()}
            disabled={hinder !== null || sparar}
            className="btn-tron flex-[2]"
          >
            {sparar ? 'Sparar…' : total === undefined ? 'Spara' : `Spara ${kr(total)}`}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Radvisning({ rad, onClick }: { rad: Radutkast; onClick: () => void }) {
  const pris = tolkaTal(rad.price);
  const vikt = tolkaTal(rad.weight);
  const fel = radHinder(rad);
  const osaker = (rad.confidence ?? 1) < OSAKER;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Ändra ${rad.name || 'vara utan namn'}`}
      className="flex w-full items-start gap-3 py-2.5 text-left"
    >
      <span className="pt-0.5 text-[18px] leading-none">{meta(rad.category).icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] text-white">{rad.name || 'Vara utan namn'}</span>
        <span className="block text-[12px] text-[var(--ink-3)]">
          {rad.quantity} {rad.unit}
          {vikt ? ` · ${num(vikt)} g` : ''}
          {vikt && pris !== undefined ? ` · ${kr((pris / vikt) * 1000)}/kg` : ''}
        </span>
        {(fel || osaker) && (
          <span className="block text-[12px] text-[#ff6b4a]">{fel ?? 'Osäker läsning, kontrollera'}</span>
        )}
      </span>
      <span className="tnum shrink-0 text-[15px] font-medium text-white/85">
        {pris === undefined ? '–' : kr(pris, true)}
      </span>
    </button>
  );
}

function Radform({
  rad,
  onChange,
  onKlar,
  onTaBort,
}: {
  rad: Radutkast;
  onChange: (nytt: Partial<Radutkast>) => void;
  onKlar: () => void;
  onTaBort: () => void;
}) {
  return (
    <div className="well my-2 flex flex-col gap-3 p-3">
      {rad.raw && <p className="text-[12px] text-[var(--ink-3)]">På kvittot: {rad.raw}</p>}
      <Falt label="Vara" value={rad.name} onChange={(name) => onChange({ name })} placeholder="Nötfärs 12%" />
      <div className="grid grid-cols-2 gap-3">
        <Falt label="Pris, kr" numerisk value={rad.price} onChange={(price) => onChange({ price })} placeholder="0" />
        <Valj
          label="Kategori"
          value={rad.category}
          onChange={(category) => onChange({ category: category as FoodCategory })}
          options={FOOD_CATEGORIES.map((c) => [c, CATEGORY_META[c].label])}
        />
        <Falt label="Antal" numerisk value={rad.quantity} onChange={(quantity) => onChange({ quantity })} />
        <Valj
          label="Enhet"
          value={rad.unit}
          onChange={(unit) => onChange({ unit: unit as Unit })}
          options={UNITS.map((u) => [u, u === 'forp' ? 'förp' : u])}
        />
        <Falt label="Total vikt, g" numerisk value={rad.weight} onChange={(weight) => onChange({ weight })} placeholder="valfritt" />
        <Falt label="Total volym, ml" numerisk value={rad.volume} onChange={(volume) => onChange({ volume })} placeholder="valfritt" />
      </div>
      <div className="flex items-center justify-between">
        <button type="button" onClick={onTaBort} className="flex items-center gap-1.5 py-1 text-[14px] text-[var(--ink-2)]">
          <IconTrash className="w-4 h-4" /> Ta bort varan
        </button>
        <button type="button" onClick={onKlar} className="px-2 py-1 text-[15px] font-semibold text-[var(--accent)]">
          Klar
        </button>
      </div>
    </div>
  );
}

/** Bucketen är privat, så bilden hämtas med en länk som gäller i tio minuter. */
function Kvittobild({ path }: { path: string }) {
  const { imageUrl } = useStore();
  const [visa, setVisa] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [fel, setFel] = useState(false);

  useEffect(() => {
    if (!visa) return;
    let aktuell = true;
    setFel(false);
    void imageUrl(path)
      .catch(() => null)
      .then((u) => {
        if (!aktuell) return;
        setUrl(u);
        setFel(u === null);
      });
    return () => {
      aktuell = false;
    };
  }, [visa, path, imageUrl]);

  return (
    <div className="mt-3">
      <button
        type="button"
        aria-expanded={visa}
        onClick={() => setVisa(!visa)}
        className="text-[14px] font-medium text-[var(--accent)]"
      >
        {visa ? 'Dölj bilden' : 'Visa bilden'}
      </button>
      {visa && fel && (
        <p role="alert" className="mt-2 text-[13px] text-[#ff6b4a]">
          Bilden gick inte att hämta. Dölj den och försök igen.
        </p>
      )}
      {visa && url && !fel && (
        <a href={url} target="_blank" rel="noreferrer" className="mt-2 block">
          {/* Signerad, kortlivad adress: next/image hade cachat en privat bild. */}
          <img
            src={url}
            alt="Foto av kvittot"
            onError={() => setFel(true)}
            className="max-h-[60vh] w-full rounded-[var(--r-well)] object-contain"
          />
        </a>
      )}
    </div>
  );
}

function Falt({
  label,
  value,
  onChange,
  placeholder,
  numerisk = false,
  typ = 'text',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  numerisk?: boolean;
  typ?: string;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="micro">{label}</span>
      <input
        type={typ}
        inputMode={numerisk ? 'decimal' : undefined}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="field px-3.5 py-2.5 text-[16px]"
      />
    </label>
  );
}

function Valj({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="micro">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="field px-3 py-2.5 text-[16px]"
      >
        {options.map(([v, t]) => (
          <option key={v} value={v} className="bg-[#151a21]">
            {t}
          </option>
        ))}
      </select>
    </label>
  );
}
