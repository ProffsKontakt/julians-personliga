'use client';

import dynamic from 'next/dynamic';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

/** Rutan hämtas först när den öppnas, så att den aldrig fördröjer starten. */
const Ruta = dynamic(() => import('./Ruta'), { ssr: false });

const Kontext = createContext<{ oppna: (trad?: string) => void; oppen: boolean; svar: number }>({ oppna: () => {}, oppen: false, svar: 0 });
/** Öppnar Jarvis: ett visst samtal ur biblioteket, annars dagens. */
export const useJarvis = () => useContext(Kontext).oppna;
/** Om rutan är öppen, och hur många svar som blivit klara: när biblioteket ska läsas om. */
export const useJarvislage = () => useContext(Kontext);

/**
 * Ligger i layouten, så att ett svar skrivs klart och finns kvar även om man
 * stänger rutan och byter flik under tiden.
 */
export function JarvisProvider({ children }: { children: ReactNode }) {
  const [lage, setLage] = useState<'aldrig' | 'oppen' | 'stangd'>('aldrig');
  const [vald, setVald] = useState<string | null>(null);
  const oppna = useCallback((trad?: string) => {
    setVald(trad ?? null);
    setLage('oppen');
  }, []);
  const [svar, setSvar] = useState(0);
  const vidKlar = useCallback(() => setSvar((n) => n + 1), []);
  const oppen = lage === 'oppen';
  const varde = useMemo(() => ({ oppna, oppen, svar }), [oppna, oppen, svar]);
  return (
    <Kontext value={varde}>
      {children}
      {lage !== 'aldrig' && <Ruta opened={oppen} vald={vald} vidKlar={vidKlar} onClose={() => setLage('stangd')} />}
    </Kontext>
  );
}
