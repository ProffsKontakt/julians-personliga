'use client';

import { App, Page } from 'konsta/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useStore } from '@/lib/store';
import { arAktiv, FLIKAR, type TronAccent } from './flikar';
import { IconBulb, IconJarvis, IconWarning } from './icons';
import { useJarvis } from './jarvis/Jarvis';
import { GlassCard } from './ui';

interface ShellProps {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  /** Hem har kärnan mitt i sidan och ska inte ha den i rubriken också. */
  egenKarna?: boolean;
  /** Överstyr accentfärgen. Utan den härleds den ur rutten. */
  tron?: TronAccent;
  children: ReactNode;
}

export default function Shell({ title, tron, egenKarna = false, children, ...props }: ShellProps) {
  const pathname = usePathname();
  const { loadFailed } = useStore();
  // Kunde inget hämtas är sidan inte tom, den är okänd. Då visas varken
  // innehåll, "0 affärer" i underrubriken eller en knapp för att lägga till.
  // Kontot behöver ingen data och ska gå att nå ändå.
  const okand = loadFailed && pathname !== '/konto';
  const subtitle = okand ? undefined : props.subtitle;
  const right = okand ? undefined : props.right;
  const accent = tron ?? FLIKAR.find((t) => arAktiv(t.href, pathname))?.tron ?? 'bla';

  return (
    /*
     * Sidoraden ligger som flex-syskon UTANFÖR <App>. Konstas App är
     * `relative` och dess Page `absolute inset-0` — en sidorad inuti hade
     * antingen legat under sidan eller tvingat Page ur sitt eget koordinat-
     * system. Som syskon får Page i stället hela flex-barnet som ram, och
     * Konsta behöver inte röras alls.
     */
    <div data-tron={accent} className="flex h-full w-full">
      {/* Ambient ligger inuti det tema-satta trädet så den ärver accenten.
          Den är `fixed` och täcker ändå hela vyn — wrappern skapar ingen
          stacking context som kunde fånga in den. */}
      <div className="ambient" aria-hidden="true" />

      <Rail pathname={pathname} />

      <div className="relative min-w-0 flex-1">
        <App theme="ios" dark safeAreas>
          <Page className="!bg-transparent">
            <Topprad title={title} subtitle={subtitle} right={right} karna={!egenKarna} jarvis={!okand} />

            {/* Desktop: egen rubrikrad. En 34px-titel längst ut till vänster
                medan innehållet ligger centrerat hade läst som ett fel. */}
            <header className="hidden lg:block">
              <div className="relative mx-auto flex w-full max-w-[1180px] items-start justify-between px-8 pt-10 pb-2">
                {!egenKarna && <span data-karna="0.9" aria-hidden className="absolute top-1 right-24 h-28 w-28" />}
                <div>
                  <h1 className="text-[28px] font-semibold tracking-tight text-white">{title}</h1>
                  {subtitle && <p className="mt-0.5 text-[14px] text-[var(--ink-2)]">{subtitle}</p>}
                </div>
                {right}
              </div>
            </header>

            <div className="page-pad infallning">
              <div className="mx-auto w-full max-w-[1180px] lg:px-8">
                <Statusrad />
                {okand ? null : children}
              </div>
            </div>
          </Page>
        </App>
      </div>
    </div>
  );
}

/**
 * Telefonens toppar. Raden ligger direkt i sidan: en `sticky` inuti en egen
 * wrapper följer med wrappern ut ur bild, och så försvann både titeln och
 * plusknappen så fort man rullade.
 */
function Topprad({
  title,
  subtitle,
  right,
  karna,
  jarvis,
}: Pick<ShellProps, 'title' | 'subtitle' | 'right'> & { karna: boolean; jarvis: boolean }) {
  const oppnaJarvis = useJarvis();
  const rubrik = useRef<HTMLDivElement>(null);
  const [rullad, setRullad] = useState(false);

  useEffect(() => {
    const el = rubrik.current;
    if (!el) return;
    const vakt = new IntersectionObserver(
      ([post]) => setRullad(!post.isIntersecting && post.boundingClientRect.height > 0),
      { rootMargin: '-60px 0px 0px' },
    );
    vakt.observe(el);
    return () => vakt.disconnect();
  }, []);

  return (
    <>
      <div className="topprad lg:hidden" data-rullad={rullad ? '' : undefined}>
        <div className="relative flex h-11 items-center justify-end">
          <span
            aria-hidden
            className="topptitel absolute inset-x-20 truncate text-center text-[17px] font-semibold text-white"
          >
            {title}
          </span>
          {jarvis && (
            <div className="glas tryck toppknapp pointer-events-auto flex h-11 min-w-11 items-center justify-center">
              <button type="button" onClick={() => oppnaJarvis()} aria-label="Fråga Jarvis" className="text-[var(--accent)]">
                <IconJarvis className="h-6 w-6" />
              </button>
              {right}
            </div>
          )}
        </div>
      </div>
      <div className="relative px-5 pb-2 lg:hidden">
        {/* Kärnans plats i rubriken. Den ritas av <Rymd>, bakom texten. */}
        {karna && <span data-karna="0.85" aria-hidden className="absolute -top-9 right-4 h-[122px] w-[122px]" />}
        <div ref={rubrik}>
          <h1 className="text-[34px] leading-tight font-bold tracking-tight text-white">{title}</h1>
        </div>
        {subtitle && <p className="mt-0.5 text-[14px] text-[var(--ink-2)]">{subtitle}</p>}
      </div>
    </>
  );
}

/** Läs- och skrivfel, på samma plats på varje skärm. */
function Statusrad() {
  const { error, loadFailed, clearError, reload } = useStore();
  const [laddar, setLaddar] = useState(false);
  if (!error && !loadFailed) return null;

  return (
    <div className="px-4 pt-3 lg:px-0" role="alert">
      <GlassCard className="flex items-start gap-3">
        <IconWarning className="w-5 h-5 shrink-0 text-[#ff6b4a]" />
        <div className="min-w-0 flex-1 text-[14px] leading-relaxed">
          {loadFailed && (
            <p className="font-medium text-white">
              Din data gick inte att hämta. Den är inte borta, bara oåtkomlig just nu.
            </p>
          )}
          <p className="break-words text-[var(--ink-2)]">{error}</p>
          <div className="mt-1 flex gap-5 font-medium text-[var(--accent)]">
            <button
              type="button"
              className="py-1.5"
              disabled={laddar}
              onClick={async () => {
                setLaddar(true);
                await reload();
                setLaddar(false);
              }}
            >
              {laddar ? 'Hämtar…' : 'Hämta igen'}
            </button>
            {!loadFailed && (
              <button type="button" className="py-1.5" onClick={clearError}>
                Stäng
              </button>
            )}
          </div>
        </div>
      </GlassCard>
    </div>
  );
}

/**
 * Sidoraden på desktop. Ersätter tabbaren — en flytande tabbrad mitt i en
 * 1600 px bred skärm ser ut som en telefon som glömts kvar.
 */
function Rail({ pathname }: { pathname: string }) {
  const { user } = useStore();
  const oppnaJarvis = useJarvis();
  return (
    <aside className="relative z-40 hidden w-[92px] shrink-0 flex-col items-center border-r-[0.5px] border-[var(--hair)] py-7 lg:flex">
      <Link href="/" className="mb-8 block" aria-label="Hem">
        <Monogram />
      </Link>

      <nav className="flex w-full flex-col items-center gap-1">
        {FLIKAR.map(({ href, label, Icon, tron }) => {
          const active = arAktiv(href, pathname);
          return (
            <Link
              key={href}
              href={href}
              prefetch
              data-tron={tron}
              aria-current={active ? 'page' : undefined}
              className="group relative flex w-full flex-col items-center gap-1.5 py-3 transition-opacity duration-200"
              style={{ opacity: active ? 1 : 0.45 }}
            >
              {/* Aktiv rad markeras med ett ljusstreck på kanten, inte med en
                  ifylld platta. Ljus sitter på kanter i den här världen. */}
              {active && (
                <span
                  aria-hidden
                  className="absolute left-0 top-1/2 h-8 w-[2px] -translate-y-1/2 rounded-r"
                  style={{
                    background: 'var(--accent)',
                    boxShadow: '0 0 12px 0 rgb(var(--accent-rgb) / 0.8)',
                  }}
                />
              )}
              <Icon
                className="w-[22px] h-[22px]"
                style={active ? { color: 'var(--accent)' } : { color: 'white' }}
              />
              <span
                className="text-[10px] font-semibold tracking-[0.1em] uppercase"
                style={{ color: active ? 'var(--accent)' : 'var(--ink-2)' }}
              >
                {label}
              </span>
            </Link>
          );
        })}
      </nav>

      <button
        type="button"
        onClick={() => oppnaJarvis()}
        aria-label="Fråga Jarvis"
        className="mt-auto flex w-full flex-col items-center gap-1.5 py-3 text-white opacity-45 transition-opacity hover:opacity-100"
      >
        <IconJarvis className="h-[24px] w-[24px]" />
        <span className="text-[10px] font-semibold tracking-[0.1em] uppercase">Jarvis</span>
      </button>

      <Link
        href="/tankar"
        prefetch
        aria-current={pathname === '/tankar' ? 'page' : undefined}
        className={`flex w-full flex-col items-center gap-1.5 py-3 transition-opacity hover:opacity-100 ${
          pathname === '/tankar' ? 'text-[var(--accent)]' : 'text-white opacity-45'
        }`}
      >
        <IconBulb className="h-[22px] w-[22px]" />
        <span className="text-[10px] font-semibold tracking-[0.1em] uppercase">Tankar</span>
      </Link>

      <Link
        href="/konto"
        className="flex flex-col items-center gap-1.5 py-3 opacity-45 transition-opacity hover:opacity-100"
        aria-label="Konto"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--hair)] text-[12px] font-semibold text-white">
          {user?.email?.charAt(0).toUpperCase()}
        </span>
      </Link>
    </aside>
  );
}

/** Hexagon — motivet går igenom hela filmen. */
export function Monogram({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 34" className={className} aria-hidden>
      <path
        d="M16 1.5 30 9.5v16L16 33.5 2 25.5v-16L16 1.5Z"
        fill="none"
        stroke="var(--accent)"
        strokeWidth="1.25"
        opacity="0.55"
      />
      <path
        d="M16 7 25 12.2v10.6L16 28l-9-5.2V12.2L16 7Z"
        fill="none"
        stroke="var(--accent)"
        strokeWidth="1.25"
      />
      <circle cx="16" cy="17.5" r="2.4" fill="var(--accent)" />
    </svg>
  );
}
