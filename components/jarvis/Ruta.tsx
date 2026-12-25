'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Svarstext from '@/components/analys/Svarstext';
import { useStromsvar, vantande, type Pagar } from '@/components/analys/useStromsvar';
import { IconJarvis, IconPlus, IconSamtal, IconWarning } from '@/components/icons';
import { Hanvisning } from '@/components/marknad/Kallor';
import { usePortfolj } from '@/components/marknad/usePortfolj';
import Sidopanel from '@/components/Sidopanel';
import { fyllI } from '@/lib/jarvis/belopp';
import { HOGST_TECKEN } from '@/lib/jarvis/fraga';
import type { Replik } from '@/lib/jarvis/lager';
import { useStore } from '@/lib/store';
import { today } from '@/lib/utils';

const FORSLAG: [string, string[]][] = [
  ['/foretag', ['Hur ser trenden ut de senaste månaderna?', 'Når vi målet i den här takten?', 'Vad drar ner marginalen?', 'Vilken leadkälla går bäst?']],
  ['/kapital', ['Hur går mina fonder?', 'Vad är jag för beroende av?', 'Vilken fond är svagast, och varför?', 'Vad har hänt på marknaden den här veckan?']],
  ['/kvitton', ['Vart går matpengarna?', 'Äter jag dyrare än förra månaden?']],
  ['/kraft', ['Tränar jag mer eller mindre än förut?', 'Vad borde nästa pass vara?']],
  ['/', ['Hur ligger jag till?', 'Hur går mina fonder?', 'Hur ser trenden ut i bolaget?', 'Vad borde jag göra åt först?']],
];

const LAGE: Record<Pagar['lage'], string> = {
  tanker: 'Läser siffrorna…',
  soker: 'Söker på webben…',
  skriver: 'Skriver…',
  vantar: 'Skriver klart på servern…',
};

const NYCKEL = 'jarvis.samtal';
const dagen = (iso: string) => today(new Date(iso));
const dagnamn = (iso: string) =>
  new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/**
 * Vilket samtal som visas. Det valda ur biblioteket, annars dagens senaste.
 * En ny dag börjar ett nytt, så att biblioteket får samtal och inte en enda lång rulle.
 */
function useTrad(opened: boolean, vald: string | null) {
  const { ready, jarvis } = useStore();
  const [trad, setTrad] = useState<string | null>(null);
  const dag = useRef('');
  const byt = useCallback((t: string) => {
    dag.current = today();
    setTrad(t);
  }, []);

  useEffect(() => {
    if (!opened || !ready) return;
    if (vald) return byt(vald);
    if (dag.current === today()) return;
    let kvar = true;
    const nytt = () => kvar && byt(crypto.randomUUID());
    // Ett svar som skrivs just nu går före: det är det man vill se.
    const skrivs = vantande(NYCKEL)?.plats;
    if (skrivs?.length === 36) return byt(skrivs);
    jarvis.senaste().then(
      (s) => (s && dagen(s.skapad) === today() ? kvar && byt(s.trad) : nytt()),
      nytt,
    );
    return () => {
      kvar = false;
    };
  }, [opened, vald, ready, jarvis, byt]);

  return [trad, byt] as const;
}

export default function Ruta({
  opened,
  vald,
  vidKlar,
  onClose,
}: {
  opened: boolean;
  vald: string | null;
  vidKlar: () => void;
  onClose: () => void;
}) {
  const { ready, jarvis, activeCompany } = useStore();
  const { andelar } = usePortfolj();
  const sida = usePathname();
  const [trad, bytTrad] = useTrad(opened, vald);
  const [text, setText] = useState('');
  const { rader, pagar, fel, skicka } = useStromsvar<Replik>({
    nyckel: NYCKEL,
    plats: trad ?? '',
    url: '/api/jarvis',
    vidKlar,
    // Läses om varje gång rutan öppnas: samtalet kan ha tagits bort i biblioteket.
    redo: ready && opened && trad !== null,
    las: useCallback(() => jarvis.las(trad!), [jarvis, trad]),
    tillRad: (id, fraga, { svar, kallor }, belopp) => ({ id, trad: trad!, skapad: new Date().toISOString(), fraga, svar, belopp, kallor }),
  });

  const stallda = new Set(rader?.slice(-4).map((r) => r.fraga));
  const forslag = FORSLAG.find(([v]) => sida.startsWith(v))![1].filter((f) => !stallda.has(f)).slice(0, 4);

  function fraga(f: string) {
    if (!f.trim() || pagar || !trad) return;
    setText('');
    const { sektorer, lander, bolag } = andelar();
    void skicka(f.trim(), { trad, sida, foretag: activeCompany?.id, genom: { sektorer, lander, bolag } });
  }

  // Det senaste ligger underst. Har man rullat upp för att läsa får det ligga still.
  const slut = useRef<HTMLDivElement>(null);
  const tillSlutet = () => {
    const el = slut.current?.closest('dialog');
    if (el) el.scrollTop = el.scrollHeight;
  };
  const vidSlutet = useRef(true);
  useEffect(() => {
    const el = slut.current?.closest('dialog');
    if (!el) return;
    const mark = () => (vidSlutet.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60);
    el.addEventListener('scroll', mark, { passive: true });
    return () => el.removeEventListener('scroll', mark);
  }, []);
  const pagarId = pagar?.id;
  useEffect(tillSlutet, [opened, trad, pagarId]);
  useLayoutEffect(() => {
    if (vidSlutet.current) tillSlutet();
  }, [rader, pagar?.svar, pagar?.lage, fel]);

  return (
    <Sidopanel
      opened={opened}
      onClose={onClose}
      etikett="Jarvis"
      rubrik={
        <div className="flex items-center gap-2">
          <IconJarvis className={`h-6 w-6 text-[var(--accent)] ${pagar ? 'animate-pulse' : ''}`} />
          <h2 className="text-[17px] font-semibold text-white">Jarvis</h2>
          <span className="micro !text-[10px]">beta</span>
        </div>
      }
      atgarder={
        <>
          <button
            type="button"
            aria-label="Nytt samtal"
            disabled={!pagar && !rader?.length}
            onClick={() => bytTrad(crypto.randomUUID())}
            className="tryck relative flex h-11 w-11 items-center justify-center rounded-full text-[var(--accent)] disabled:opacity-30"
          >
            <IconPlus className="h-6 w-6" />
          </button>
          <Link
            href="/samtal"
            onClick={onClose}
            aria-label="Alla samtal"
            className="tryck relative flex h-11 w-11 items-center justify-center rounded-full text-[var(--accent)]"
          >
            <IconSamtal className="h-6 w-6" />
          </Link>
        </>
      }
      fot={<Skrivfalt text={text} setText={setText} upptagen={!!pagar} onSkicka={() => fraga(text)} />}
    >
      <div className="flex flex-col gap-5 pt-2 pb-3" role="log" aria-label="Samtalet">
        {rader?.length === 0 && !pagar && (
          <p className="text-[15px] leading-relaxed text-[var(--ink-2)]">
            Till din tjänst. Jag ser dina fonder, bolaget, maten och träningen, och kan slå upp resten på webben.
          </p>
        )}
        {rader?.map((r, i) => (
          <Fragment key={r.id}>
            {dagen(r.skapad) !== (i > 0 ? dagen(rader[i - 1].skapad) : today()) && (
              <p className="micro text-center">{dagen(r.skapad) === today() ? 'I dag' : dagnamn(r.skapad)}</p>
            )}
            <Fraga fraga={r.fraga}>
              <Svarstext svar={fyllI(r.svar, r.belopp)} kallor={r.kallor} />
              <Hanvisning nummer={r.kallor.map((_, i) => i + 1)} kallor={r.kallor} />
            </Fraga>
          </Fragment>
        ))}
        {pagar && (
          <Fraga fraga={pagar.fraga}>
            {pagar.svar && <Svarstext svar={fyllI(pagar.svar, pagar.belopp ?? {}).replace(/\s?\[\d*\]?$/, '')} kallor={[]} />}
            <p role="status" className={pagar.lage === 'skriver' ? 'sr-only' : 'text-[13px] text-[var(--ink-2)]'}>
              {LAGE[pagar.lage]}
            </p>
          </Fraga>
        )}
        {fel && (
          <p role="alert" className="flex items-start gap-2 text-[14px] leading-relaxed text-white/80">
            <IconWarning className="h-5 w-5 shrink-0 text-[#ff6b4a]" />
            {fel}
          </p>
        )}
        {!pagar && rader && (
          <ul className="flex flex-col items-start gap-2">
            {forslag.map((f) => (
              <li key={f}>
                <button
                  type="button"
                  onClick={() => fraga(f)}
                  className="tryck relative min-h-11 rounded-full border border-[rgb(var(--accent-rgb)/0.3)] px-4 py-2 text-left text-[14px] text-[var(--accent)]"
                >
                  {f}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div ref={slut} />
      </div>
    </Sidopanel>
  );
}

function Fraga({ fraga, children }: { fraga: string | null; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      {fraga && (
        <p className="well ml-auto w-fit max-w-[85%] px-3.5 py-2.5 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-white">
          {fraga}
        </p>
      )}
      {children}
    </div>
  );
}

function Skrivfalt({
  text,
  setText,
  upptagen,
  onSkicka,
}: {
  text: string;
  setText: (v: string) => void;
  upptagen: boolean;
  onSkicka: () => void;
}) {
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSkicka();
      }}
    >
      <textarea
        rows={1}
        aria-label="Skriv till Jarvis"
        placeholder="Skriv till Jarvis"
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, HOGST_TECKEN))}
        onKeyDown={(e) => {
          // På telefonen är retur en ny rad. isComposing: retur väljer ett ordförslag.
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || !matchMedia('(pointer: fine)').matches) return;
          e.preventDefault();
          onSkicka();
        }}
        className="field field-sizing-content max-h-40 min-h-11 flex-1 resize-none !rounded-[22px] px-4 py-2.5 text-[16px] leading-snug"
      />
      <button
        type="submit"
        disabled={upptagen || !text.trim()}
        aria-label="Skicka"
        className="tryck relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[#07090c] transition-opacity disabled:opacity-30"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
        </svg>
      </button>
    </form>
  );
}
