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
import Skrivfalt from '@/components/Skrivfalt';
import { fyllI } from '@/lib/jarvis/belopp';
import { allmannaFragor, type Amne } from '@/lib/jarvis/forslag';
import { HOGST_TECKEN } from '@/lib/jarvis/fraga';
import type { Replik } from '@/lib/jarvis/lager';
import { useStore } from '@/lib/store';
import { today } from '@/lib/utils';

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
  const { ready, jarvis, activeCompany, state } = useStore();
  const { andelar } = usePortfolj();
  const sida = usePathname();
  const [trad, bytTrad] = useTrad(opened, vald);
  const [text, setText] = useState('');
  const { rader, pagar, forslagTill, fel, skicka } = useStromsvar<Replik>({
    nyckel: NYCKEL,
    plats: trad ?? '',
    url: '/api/jarvis',
    vidKlar,
    // Läses om varje gång rutan öppnas: samtalet kan ha tagits bort i biblioteket.
    redo: ready && opened && trad !== null,
    las: useCallback(() => jarvis.las(trad!), [jarvis, trad]),
    tillRad: (id, fraga, { svar, kallor }, belopp) => ({ id, trad: trad!, skapad: new Date().toISOString(), fraga, svar, belopp, kallor, forslag: null }),
  });

  const sista = rader?.at(-1);
  const stallda = rader?.map((r) => r.fraga) ?? [];
  const finns = ([['kapital', state.holdings], ['foretag', state.deals], ['kvitton', state.receipts], ['kraft', state.workouts]] as [Amne, unknown[]][])
    .filter(([, alla]) => alla.length > 0)
    .map(([a]) => a);
  const allmanna = allmannaFragor({ sida, amne: sista?.forslag?.amne ?? null, finns, stallda });

  function fraga(f: string) {
    if (!f.trim() || pagar || !trad) return;
    setText('');
    const { sektorer, lander, bolag } = andelar();
    void skicka(f.trim(), { trad, sida, foretag: activeCompany?.id, genom: { sektorer, lander, bolag } });
  }

  // Det senaste ligger underst. Förslagen får aldrig knuffa ut frågan de hör till.
  const slut = useRef<HTMLDivElement>(null);
  const tillSlutet = useCallback((skrivs: boolean, bakat: boolean) => {
    const el = slut.current?.closest('dialog');
    if (!el) return;
    const fraga = [...el.querySelectorAll('[data-fraga]')].at(-1);
    const overst = fraga && !skrivs ? el.scrollTop + fraga.getBoundingClientRect().top - el.getBoundingClientRect().top - 72 : Infinity;
    const mal = Math.min(el.scrollHeight - el.clientHeight, overst);
    el.scrollTop = bakat ? mal : Math.max(el.scrollTop, mal);
  }, []);
  const vidSlutet = useRef(true);
  useEffect(() => {
    const el = slut.current?.closest('dialog');
    if (!el) return;
    const mark = () => (vidSlutet.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60);
    el.addEventListener('scroll', mark, { passive: true });
    return () => el.removeEventListener('scroll', mark);
  }, []);
  const pagarId = pagar?.id;
  useEffect(() => tillSlutet(!!pagarId, true), [opened, trad, pagarId, tillSlutet]);
  useLayoutEffect(() => {
    if (vidSlutet.current) tillSlutet(!!pagarId, false);
  }, [rader, pagarId, pagar?.svar, pagar?.lage, forslagTill, fel, tillSlutet]);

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
      fot={<Skrivfalt etikett="Skriv till Jarvis" hogst={HOGST_TECKEN} text={text} setText={setText} upptagen={!!pagar} onSkicka={() => fraga(text)} />}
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
        {!pagar && rader && (forslagTill ? (
          <p role="status" className="text-[13px] text-[var(--ink-2)]">Tänker ut följdfrågor…</p>
        ) : (
          <>
            {sista?.forslag && <Forslagen rubrik="Fråga vidare" fragor={sista.forslag.fragor} onValj={fraga} />}
            <Forslagen rubrik={sista ? 'Något annat' : null} fragor={allmanna} onValj={fraga} />
          </>
        ))}
        <div ref={slut} />
      </div>
    </Sidopanel>
  );
}

function Fraga({ fraga, children }: { fraga: string | null; children: React.ReactNode }) {
  return (
    <div className="space-y-3" data-fraga>
      {fraga && (
        <p className="well ml-auto w-fit max-w-[85%] px-3.5 py-2.5 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-white">
          {fraga}
        </p>
      )}
      {children}
    </div>
  );
}

function Forslagen({ rubrik, fragor, onValj }: { rubrik: string | null; fragor: string[]; onValj: (f: string) => void }) {
  return (
    <section aria-label={rubrik ?? 'Förslag'} className="space-y-2">
      {rubrik && <h3 className="micro">{rubrik}</h3>}
      <ul className="flex flex-col items-start gap-2">
        {fragor.map((f) => (
          <li key={f}>
            <button
              type="button"
              onClick={() => onValj(f)}
              className="tryck relative min-h-11 rounded-full border border-[rgb(var(--accent-rgb)/0.3)] px-4 py-2 text-left text-[14px] text-[var(--accent)]"
            >
              {f}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
