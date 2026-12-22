import type { WorkoutExercise } from './types';

/** Det pågående träningspasset, sparat i webbläsaren tills det nått databasen. */
export interface Passutkast {
  name: string;
  entries: WorkoutExercise[];
  /** Dagen passet påbörjades, svensk tid. */
  datum: string;
}

const NYCKEL = 'jarvis.passutkast';

export function lasPassutkast(): Passutkast | null {
  try {
    const u = JSON.parse(window.localStorage.getItem(NYCKEL) ?? 'null') as Passutkast | null;
    // Formen kan vara från en äldre version av appen. Hellre inget utkast än en krasch.
    const giltigt =
      u !== null &&
      typeof u.name === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(u.datum) &&
      Array.isArray(u.entries) &&
      u.entries.every((e) => typeof e?.exerciseId === 'string' && Array.isArray(e.sets));
    return giltigt ? u : null;
  } catch {
    return null;
  }
}

export function sparaPassutkast(utkast: Passutkast | null): void {
  try {
    if (utkast) window.localStorage.setItem(NYCKEL, JSON.stringify(utkast));
    else window.localStorage.removeItem(NYCKEL);
  } catch {
    /* Privat läge eller fullt: passet finns kvar i minnet så länge vyn är öppen. */
  }
}
