'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { arAktiv, FLIKAR } from './flikar';

const N = FLIKAR.length;

/**
 * Telefonens flikrad: en svävande glaskapsel med en lins över den valda fliken.
 *
 * Linsen innehåller en andra, förstorad kopia av hela raden, förskjuten så att
 * den ligger rätt över originalet. När linsen glider bryts ikonerna i den, och
 * varje flik visar sin egen skärms accent. Den går också att dra i.
 */
export default function Flikrad() {
  const pathname = usePathname();
  const router = useRouter();
  const rad = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; drar: boolean; i: number } | null>(null);
  const svaljKlick = useRef(false);

  // Linsen flyttar sig vid trycket, inte när sidan är klar. Målet gäller bara
  // så länge vi står kvar på sidan man tryckte på.
  const [mal, setMal] = useState<{ fran: string; i: number } | null>(null);
  const [drar, setDrar] = useState(false);
  const [senast, setSenast] = useState({ i: 0, byten: 0 });

  const aktiv = FLIKAR.findIndex((f) => arAktiv(f.href, pathname));
  // Släng målet när sidan bytts, annars gäller det igen efter ett "tillbaka".
  const gammalt = mal !== null && mal.fran !== pathname;
  if (gammalt) setMal(null);
  const vald = mal && !gammalt ? mal.i : aktiv;
  // Kontosidan har ingen flik: linsen tonas bort men stannar där den var.
  if (vald >= 0 && vald !== senast.i) setSenast({ i: vald, byten: senast.byten + 1 });

  if (pathname.startsWith('/login') || pathname.startsWith('/auth')) return null;

  /** Fingrets läge i fliksteg, 0 till N − 1. */
  function steg(x: number): number {
    const ruta = rad.current!.getBoundingClientRect();
    return Math.min(N - 1, Math.max(0, ((x - ruta.left) / ruta.width) * N - 0.5));
  }

  function ner(e: PointerEvent) {
    svaljKlick.current = false;
    if (e.isPrimary && e.button === 0) {
      drag.current = { id: e.pointerId, x: e.clientX, drar: false, i: senast.i };
    }
  }

  function flytta(e: PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.drar) {
      if (Math.abs(e.clientX - d.x) < 8) return;
      d.drar = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrar(true);
    }
    d.i = steg(e.clientX);
    // Direkt på elementet: en omritning per rörelse hade släpat efter fingret.
    rad.current!.style.setProperty('--i', String(d.i));
  }

  function slapp(avbruten: boolean) {
    const d = drag.current;
    drag.current = null;
    if (!d?.drar) return;
    svaljKlick.current = true;
    setDrar(false);
    const i = avbruten ? senast.i : Math.round(d.i);
    // React vet inte om dragets värde, så det sätts tillbaka för hand.
    rad.current!.style.setProperty('--i', String(i));
    if (i !== vald) {
      setMal({ fran: pathname, i });
      router.push(FLIKAR[i].href);
    }
  }

  return (
    <nav
      aria-label="Huvudmeny"
      className="flikrad lg:hidden"
      data-tron={FLIKAR[senast.i].tron}
      data-drar={drar ? '' : undefined}
    >
      <div
        className="glas tryck"
        onPointerDown={ner}
        onPointerMove={flytta}
        onPointerUp={() => slapp(false)}
        onPointerCancel={() => slapp(true)}
        onClickCapture={(e) => {
          if (!svaljKlick.current) return;
          svaljKlick.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <div
          ref={rad}
          className="flikrader"
          style={{ '--n': N, '--i': senast.i } as CSSProperties}
        >
          {FLIKAR.map(({ href, label, Icon }, i) => (
            <Link
              key={href}
              href={href}
              prefetch
              draggable={false}
              aria-current={i === aktiv ? 'page' : undefined}
              className="flik"
              onClick={() => setMal({ fran: pathname, i })}
            >
              <Icon className="h-6 w-6" />
              {label}
            </Link>
          ))}
          <div className="linsbana" aria-hidden style={{ opacity: vald < 0 ? 0 : 1 }}>
            <div className="linslyft">
              <div
                className="lins"
                data-droppe={senast.byten === 0 ? undefined : senast.byten % 2 ? 'a' : 'b'}
              >
                <div className="linskopia flikrader">
                  {FLIKAR.map(({ href, label, Icon, tron }) => (
                    <span key={href} className="flik" data-tron={tron}>
                      <Icon className="h-6 w-6" />
                      {label}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </nav>
  );
}
