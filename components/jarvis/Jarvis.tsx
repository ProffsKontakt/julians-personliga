'use client';

import dynamic from 'next/dynamic';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

/** Rutan hämtas först när den öppnas, så att den aldrig fördröjer starten. */
const Ruta = dynamic(() => import('./Ruta'), { ssr: false });

const Oppna = createContext<() => void>(() => {});
/** Öppnar samtalet med Jarvis. */
export const useJarvis = () => useContext(Oppna);

/**
 * Ligger i layouten, så att ett svar skrivs klart och finns kvar även om man
 * stänger rutan och byter flik under tiden.
 */
export function JarvisProvider({ children }: { children: ReactNode }) {
  const [lage, setLage] = useState<'aldrig' | 'oppen' | 'stangd'>('aldrig');
  const oppna = useCallback(() => setLage('oppen'), []);
  return (
    <Oppna value={oppna}>
      {children}
      {lage !== 'aldrig' && <Ruta opened={lage === 'oppen'} onClose={() => setLage('stangd')} />}
    </Oppna>
  );
}
