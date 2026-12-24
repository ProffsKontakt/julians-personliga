/**
 * Appens egen inställning för rörelse, på den här enheten.
 *
 * Minska rörelse på en iPhone gäller hela telefonen och släckte tidigare allt i
 * appen utan att säga till. Här väljer man för appen: full rörelse, eller det
 * telefonen säger. Valet ligger i en kaka så att första bilden från servern
 * redan är rätt.
 */
export const RORELSE = 'jarvis.rorelse';
export type Rorelse = 'full' | 'enhet';

/** Om kärnan ska följa hur telefonen hålls. Ligger bara på enheten. */
const LUTNING = 'jarvis.lutning';
const ANDRAD = 'jarvis-rorelse';

export const tolkaRorelse = (v: string | undefined): Rorelse => (v === 'enhet' ? 'enhet' : 'full');

export const lasRorelse = (): Rorelse => tolkaRorelse(document.documentElement.dataset.rorelse);

export function sattRorelse(v: Rorelse) {
  document.cookie = `${RORELSE}=${v}; path=/; max-age=31536000; samesite=strict; secure`;
  document.documentElement.dataset.rorelse = v;
  window.dispatchEvent(new Event(ANDRAD));
}

export function lasLutning(): boolean {
  try {
    return localStorage.getItem(LUTNING) === '1';
  } catch {
    return false;
  }
}

/** iPhone lämnar ut lutningen först efter en fråga, och bara på ett tryck. */
type MedFraga = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> };

export const harLutning = () => 'DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches;

export async function fragaOmLutning(): Promise<boolean> {
  const fraga = (DeviceOrientationEvent as MedFraga).requestPermission;
  if (!fraga) return true;
  try {
    return (await fraga.call(DeviceOrientationEvent)) === 'granted';
  } catch {
    return false;
  }
}

export function sattLutning(pa: boolean) {
  try {
    if (pa) localStorage.setItem(LUTNING, '1');
    else localStorage.removeItem(LUTNING);
  } catch {
    // Privat läge: valet gäller tills appen stängs.
  }
  window.dispatchEvent(new Event(ANDRAD));
}

export function vidAndrad(f: () => void): () => void {
  window.addEventListener(ANDRAD, f);
  return () => window.removeEventListener(ANDRAD, f);
}
