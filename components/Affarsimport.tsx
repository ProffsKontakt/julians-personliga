'use client';

import { Button, Sheet } from 'konsta/react';
import { useMemo, useState } from 'react';
import {
  FALT,
  gissaKolumner,
  gissaStatus,
  statustexter,
  tolkaAffarer,
  type Falt,
  type Kolumner,
} from '@/lib/affarsimport';
import { STATUS_META } from '@/lib/foretag';
import { useStore } from '@/lib/store';
import { lasText, tolkaTabell } from '@/lib/tabell';
import { DEAL_STATUSES, type DealStatus } from '@/lib/types';
import { kr, num } from '@/lib/utils';
import { Valj } from './falt';
import { SparFel } from './sparning';

const KRAVS: Falt[] = ['kund', 'status', 'varde', 'oppnad'];
/** Databasen tar emot allt i ett anrop. Större filer än så är något annat än affärer. */
const MAX_RADER = 5000;

/** Affärer ur en CSV-fil eller celler klistrade ur Excel. Ligger utanför varje Block. */
export default function Affarsimport({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  return (
    <Sheet opened={opened} onBackdropClick={onClose} className="max-h-[90vh] overflow-auto">
      {opened && <Import onClose={onClose} />}
    </Sheet>
  );
}

function Import({ onClose }: { onClose: () => void }) {
  const { state, activeCompany, importDeals, removeDeals } = useStore();
  const [text, setText] = useState('');
  const [kol, setKol] = useState<Kolumner>({});
  const [statusar, setStatusar] = useState<Record<string, DealStatus | undefined>>({});
  const [inklMoms, setInklMoms] = useState(false);
  const [lasfel, setLasfel] = useState<string | null>(null);
  const [arbetar, setArbetar] = useState(false);
  const [misslyckades, setMisslyckades] = useState(false);
  const [klara, setKlara] = useState<string[] | null>(null);

  const [rubrik, ...rader] = useMemo(() => tolkaTabell(text), [text]);
  const utfall = useMemo(
    () =>
      tolkaAffarer(rader, kol, statusar, {
        companyId: activeCompany?.id ?? '',
        inklMoms,
        befintliga: state.deals.filter((d) => d.companyId === activeCompany?.id),
      }),
    // `rader` följer av `text`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [text, kol, statusar, inklMoms, state.deals, activeCompany],
  );
  const texter = statustexter(rader, kol);
  const saknas = KRAVS.filter((f) => kol[f] === undefined).map((f) => FALT[f].label.toLowerCase());
  const summa = utfall.affarer.reduce((a, d) => a + d.varde, 0);

  function las(ny: string) {
    setLasfel(null);
    const [r, ...rest] = tolkaTabell(ny);
    if (!r || rest.length === 0) return setLasfel('Hittade inga rader. Första raden ska vara rubriker.');
    if (rest.length > MAX_RADER) return setLasfel(`Filen har ${num(rest.length)} rader. Högst ${num(MAX_RADER)} går att läsa in åt gången.`);
    setText(ny);
    valjKolumner(gissaKolumner(r.celler), rest);
  }

  function valjKolumner(k: Kolumner, r = rader) {
    setKol(k);
    setStatusar((s) => ({
      ...Object.fromEntries(statustexter(r, k).map((t) => [t.nyckel, gissaStatus(t.text)])),
      ...s,
    }));
  }

  async function importera() {
    setArbetar(true);
    setMisslyckades(false);
    const ids = await importDeals(utfall.affarer);
    setArbetar(false);
    if (ids) setKlara(ids);
    else setMisslyckades(true);
  }

  async function angra() {
    setArbetar(true);
    setMisslyckades(false);
    const ok = await removeDeals(klara!);
    setArbetar(false);
    if (ok) setKlara(null);
    else setMisslyckades(true);
  }

  if (klara) {
    return (
      <Ram rubrik={`${num(klara.length)} affärer inlagda`}>
        <p className="mt-2 text-[14px] leading-relaxed text-[var(--ink-2)]">
          Kontrollera några av dem. Blev något fel kan du ångra hela importen, men bara tills du
          stänger rutan.
        </p>
        {misslyckades && <SparFel />}
        <div className="mt-5 flex gap-2">
          <Button rounded outline onClick={() => void angra()} disabled={arbetar} className="flex-1">
            {arbetar ? 'Ångrar…' : 'Ångra importen'}
          </Button>
          <Button rounded onClick={onClose} className="btn-tron flex-1">
            Klar
          </Button>
        </div>
      </Ram>
    );
  }

  if (!rubrik) {
    return (
      <Ram rubrik="Importera affärer">
        <p className="mt-2 text-[14px] leading-relaxed text-[var(--ink-2)]">
          Exportera affärerna som CSV ur ditt CRM, eller markera och kopiera cellerna i Excel. Ta med
          rubrikraden. De läggs in i {activeCompany?.namn ?? 'det valda bolaget'}.
        </p>
        <label className="mt-4 flex flex-col gap-1.5">
          <span className="micro">CSV-fil</span>
          <input
            type="file"
            accept=".csv,.txt,.tsv,text/csv,text/plain"
            onChange={(e) => {
              const fil = e.target.files?.[0];
              if (fil) {
                fil.arrayBuffer().then(
                  (b) => las(lasText(b)),
                  () => setLasfel('Filen gick inte att öppna. Försök igen.'),
                );
              }
            }}
            className="field px-3.5 py-2.5 text-[14px]"
          />
        </label>
        <label className="mt-3 flex flex-col gap-1.5">
          <span className="micro">Eller klistra in</span>
          <textarea
            rows={4}
            value=""
            onChange={(e) => las(e.target.value)}
            placeholder="Klistra in cellerna här"
            className="field px-3.5 py-2.5 text-[16px]"
          />
        </label>
        {lasfel && (
          <p role="alert" className="mt-3 text-[13px] leading-relaxed text-[#ff6b4a]">
            {lasfel}
          </p>
        )}
        <Button rounded outline onClick={onClose} className="mt-4">
          Avbryt
        </Button>
      </Ram>
    );
  }

  return (
    <Ram rubrik="Stämmer kolumnerna?">
      <div className="mt-4 grid grid-cols-2 gap-3">
        {(Object.keys(FALT) as Falt[]).map((f) => (
          <Valj
            key={f}
            label={FALT[f].label}
            value={String(kol[f] ?? '')}
            onChange={(v) => valjKolumner({ ...kol, [f]: v === '' ? undefined : Number(v) })}
            options={[
              ['', 'Finns inte'],
              ...rubrik.celler.map((r, i): [string, string] => [String(i), r || `Kolumn ${i + 1}`]),
            ]}
          />
        ))}
      </div>

      {texter.length > 0 && (
        <>
          <h3 className="mt-6 text-[15px] font-semibold text-white">Vad betyder statusarna?</h3>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {texter.slice(0, 30).map((t) => (
              <Valj
                key={t.nyckel}
                label={t.text}
                value={statusar[t.nyckel] ?? ''}
                onChange={(v) => setStatusar({ ...statusar, [t.nyckel]: (v || undefined) as DealStatus | undefined })}
                options={[
                  ['', 'Hoppa över'],
                  ...DEAL_STATUSES.map((s): [string, string] => [s, STATUS_META[s].label]),
                ]}
              />
            ))}
          </div>
        </>
      )}

      <label className="mt-5 flex items-center gap-3 text-[14px] text-white">
        <input
          type="checkbox"
          checked={inklMoms}
          onChange={(e) => setInklMoms(e.target.checked)}
          className="h-5 w-5 accent-[var(--accent)]"
        />
        Beloppen är med 25 % moms, räkna bort den
      </label>

      <div className="well mt-5 space-y-2 p-4 text-[13px] leading-relaxed text-[var(--ink-2)]">
        {saknas.length > 0 ? (
          <p>Välj kolumn för {saknas.join(', ')}.</p>
        ) : (
          <>
            <p className="text-[15px] font-medium text-white">
              {num(utfall.affarer.length)} affärer, {kr(summa)}
            </p>
            {utfall.affarer.slice(0, 3).map((d, i) => (
              <p key={i} className="tnum">
                {d.kund} · {d.titel} · {STATUS_META[d.status].label} · {kr(d.varde)} · {d.oppnad}
              </p>
            ))}
            {utfall.utanKostnad > 0 && (
              <p>
                {num(utfall.utanKostnad)} saknar rörlig kostnad. Hela värdet räknas då som
                täckningsbidrag tills du fyller i den.
              </p>
            )}
            {utfall.dubbletter > 0 && <p>{num(utfall.dubbletter)} finns redan och hoppas över.</p>}
            {utfall.fel.length > 0 && (
              <div role="alert" className="text-[#ff6b4a]">
                <p>{num(utfall.fel.length)} {utfall.fel.length === 1 ? 'rad' : 'rader'} följer inte med:</p>
                <ul>
                  {utfall.fel.slice(0, 10).map((f) => (
                    <li key={f.nr}>
                      Rad {f.nr}: {f.text}
                    </li>
                  ))}
                  {utfall.fel.length > 10 && <li>och {num(utfall.fel.length - 10)} till.</li>}
                </ul>
              </div>
            )}
          </>
        )}
      </div>

      {misslyckades && <SparFel />}
      <div className="mt-4 flex gap-2">
        <Button rounded outline onClick={() => setText('')} className="flex-1">
          Byt fil
        </Button>
        <Button
          rounded
          onClick={() => void importera()}
          disabled={arbetar || saknas.length > 0 || utfall.affarer.length === 0}
          className="btn-tron flex-[2]"
        >
          {arbetar ? 'Lägger in…' : `Lägg in ${num(utfall.affarer.length)}`}
        </Button>
      </div>
    </Ram>
  );
}

function Ram({ rubrik, children }: { rubrik: string; children: React.ReactNode }) {
  return (
    <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto mb-4 h-1 w-9 rounded-full bg-white/25" />
      <h2 className="text-[20px] font-semibold text-white">{rubrik}</h2>
      {children}
    </div>
  );
}
