'use client';

import { Button, Sheet } from 'konsta/react';
import { useState, type FormEvent } from 'react';
import { useStore } from '@/lib/store';
import { TANKELAGEN, type Tanke, type Tankelage } from '@/lib/types';
import { Falt, Textfalt } from './falt';
import { IconPlus } from './icons';
import { Hinder, RaderaKnapp, SparFel } from './sparning';
import { GlassCard, Tabs } from './ui';

export const LAGE: Record<Tankelage, string> = { ide: 'Idéer', pagar: 'På gång', klar: 'Klart' };

/** Nästa steg för en tanke, ett tryck bort. */
const STEG: Record<Tankelage, { till: Tankelage; text: string }> = {
  ide: { till: 'pagar', text: 'Sätt igång' },
  pagar: { till: 'klar', text: 'Markera klar' },
  klar: { till: 'pagar', text: 'Öppna igen' },
};

const dag = (iso: string) =>
  new Date(iso).toLocaleDateString('sv-SE', {
    timeZone: 'Europe/Stockholm',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

/** Ett fält och en knapp: en tanke ska vara nedskriven innan den hinner försvinna. */
export function Snabbtanke({ onSparad }: { onSparad?: () => void }) {
  const { saveTanke } = useStore();
  const [text, setText] = useState('');
  const [lage, setLage] = useState<'vila' | 'sparar' | 'sparad' | 'fel'>('vila');

  async function spara(e: FormEvent) {
    e.preventDefault();
    const rubrik = text.trim();
    if (!rubrik || lage === 'sparar') return;
    setLage('sparar');
    const ok = await saveTanke({
      id: crypto.randomUUID(),
      rubrik,
      lage: 'ide',
      createdAt: new Date().toISOString(),
    });
    setLage(ok ? 'sparad' : 'fel');
    if (!ok) return;
    // Hann man börja på nästa tanke medan den förra sparades ska den stå kvar.
    setText((nu) => (nu === text ? '' : nu));
    onSparad?.();
  }

  return (
    <>
      <form onSubmit={(e) => void spara(e)} className="mt-2.5 flex gap-2">
        <input
          aria-label="Skriv ned en tanke"
          placeholder="Vad vill du göra eller bygga?"
          enterKeyHint="done"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (lage !== 'sparar') setLage('vila');
          }}
          className="field min-w-0 flex-1 px-3.5 py-2.5 text-[16px]"
        />
        <button
          type="submit"
          aria-label="Spara tanken"
          disabled={!text.trim() || lage === 'sparar'}
          className="tryck relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[rgb(var(--accent-rgb)/0.4)] text-[var(--accent)] disabled:opacity-40"
        >
          <IconPlus className="h-5 w-5" />
        </button>
      </form>
      {lage === 'sparad' && (
        <p role="status" className="mt-2 text-[13px] text-[var(--accent)]">
          Nedskriven.
        </p>
      )}
      {lage === 'fel' && <SparFel className="mt-3" />}
    </>
  );
}

/** Tre lägen: kolumner bredvid varandra på en dator, ett i taget på telefonen. */
export function Board({ onOppna }: { onOppna: (t: Tanke) => void }) {
  const { state } = useStore();
  const [vald, setVald] = useState<Tankelage>('ide');
  const per = (l: Tankelage) => state.tankar.filter((t) => t.lage === l);

  return (
    <>
      <GlassCard accent>
        <span className="micro">Ny tanke</span>
        <Snabbtanke onSparad={() => setVald('ide')} />
      </GlassCard>

      <div className="mt-4 lg:hidden">
        <Tabs
          value={vald}
          onChange={setVald}
          options={TANKELAGEN.map((l) => [l, `${LAGE[l]} ${per(l).length}`] as const)}
        />
      </div>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-3">
        {TANKELAGEN.map((l) => (
          <section key={l} aria-label={LAGE[l]} className={`min-w-0 ${l === vald ? '' : 'hidden lg:block'}`}>
            <h2 className="micro hidden px-1 pb-2.5 lg:block">
              {LAGE[l]} <span className="tnum text-[var(--ink-3)]">{per(l).length}</span>
            </h2>
            {per(l).length === 0 ? (
              <p className="px-1 py-6 text-[14px] leading-relaxed text-[var(--ink-3)]">{TOMT[l]}</p>
            ) : (
              <ul className="space-y-3">
                {per(l).map((t) => (
                  <li key={t.id}>
                    <Kort tanke={t} onOppna={() => onOppna(t)} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </>
  );
}

const TOMT: Record<Tankelage, string> = {
  ide: 'Inga idéer här just nu. Skriv ned nästa i fältet ovanför.',
  pagar: 'Inget på gång. Tryck Sätt igång på en idé när du börjar med den.',
  klar: 'Inget klart än.',
};

function Kort({ tanke, onOppna }: { tanke: Tanke; onOppna: () => void }) {
  const { saveTanke } = useStore();
  const [flyttar, setFlyttar] = useState(false);
  const steg = STEG[tanke.lage];

  return (
    <GlassCard className="!p-0">
      <button type="button" onClick={onOppna} className="block w-full px-4 pt-4 pb-2 text-left">
        <span className="line-clamp-4 text-[16px] leading-snug font-semibold break-words text-white">
          {tanke.rubrik}
        </span>
        {tanke.anteckning && (
          <span className="mt-1.5 line-clamp-4 text-[14px] leading-relaxed break-words whitespace-pre-line text-[var(--ink-2)]">
            {tanke.anteckning}
          </span>
        )}
      </button>
      <div className="flex items-center justify-between gap-3 px-4 pb-1.5">
        <span className="tnum text-[12px] text-[var(--ink-3)]">{dag(tanke.createdAt)}</span>
        <button
          type="button"
          aria-label={`${steg.text}: ${tanke.rubrik}`}
          disabled={flyttar}
          onClick={async () => {
            setFlyttar(true);
            await saveTanke({ ...tanke, lage: steg.till });
            setFlyttar(false);
          }}
          className="min-h-11 text-[13px] font-medium text-[var(--accent)] disabled:opacity-50"
        >
          {steg.text}
        </button>
      </div>
    </GlassCard>
  );
}

/** Ligger utanför varje Block, annars hamnar arket under tabbaren. */
export function Tankeark({
  tanke,
  onClose,
}: {
  /** Tanken som ändras, null för en ny, undefined när arket är stängt. */
  tanke: Tanke | null | undefined;
  onClose: () => void;
}) {
  return (
    <Sheet opened={tanke !== undefined} onBackdropClick={onClose} className="max-h-[90vh] overflow-auto">
      {tanke !== undefined && <Formular start={tanke} onClose={onClose} />}
    </Sheet>
  );
}

function Formular({ start, onClose }: { start: Tanke | null; onClose: () => void }) {
  const { saveTanke, removeTanke } = useStore();
  const [f, setF] = useState<Tanke>(
    () => start ?? { id: crypto.randomUUID(), rubrik: '', lage: 'ide', createdAt: new Date().toISOString() },
  );
  const [sparar, setSparar] = useState(false);
  const [misslyckades, setMisslyckades] = useState(false);
  const hinder = f.rubrik.trim() ? null : 'Skriv vad tanken handlar om.';

  async function spara() {
    setSparar(true);
    setMisslyckades(false);
    const ok = await saveTanke({
      ...f,
      rubrik: f.rubrik.trim(),
      anteckning: f.anteckning?.trim() || undefined,
    });
    setSparar(false);
    if (ok) onClose();
    else setMisslyckades(true);
  }

  return (
    <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto mb-4 h-1 w-9 rounded-full bg-white/25" />
      <div className="flex items-center justify-between">
        <h2 className="text-[20px] font-semibold text-white">{start ? 'Tanken' : 'Ny tanke'}</h2>
        {start && (
          <RaderaKnapp
            etikett={`Ta bort ${start.rubrik}`}
            fraga={`”${start.rubrik}” försvinner från tankeboarden.`}
            onRadera={async () => {
              const ok = await removeTanke(start.id);
              if (ok) onClose();
              return ok;
            }}
            className="-my-3 -mr-1 p-3"
          />
        )}
      </div>
      <div className="mt-4 space-y-3">
        <Falt
          label="Tanken"
          value={f.rubrik}
          onChange={(rubrik) => setF({ ...f, rubrik })}
          placeholder="Vad vill du göra eller bygga?"
        />
        <Textfalt
          label="Anteckningar"
          value={f.anteckning ?? ''}
          onChange={(anteckning) => setF({ ...f, anteckning })}
          placeholder="Varför, hur, länkar, första steget"
        />
        <Tabs
          value={f.lage}
          onChange={(lage) => setF({ ...f, lage })}
          options={TANKELAGEN.map((l) => [l, LAGE[l]] as const)}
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
