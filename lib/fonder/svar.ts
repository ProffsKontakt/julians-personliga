import { requireUser } from '@/lib/supabase/server';

/** Inloggning först, och ett läsbart fel om en källa inte svarar. */
export async function medInloggning(jobb: () => Promise<object>): Promise<Response> {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  try {
    return Response.json(await jobb());
  } catch (e) {
    console.error('fonder', e);
    return Response.json(
      { error: 'kalla', message: 'Fonddata gick inte att hämta just nu. Försök igen om en stund.' },
      { status: 502 },
    );
  }
}

/** Högst 40 giltiga ISIN ur en okänd kropp. */
export function isinLista(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [
    ...new Set(v.filter((x): x is string => typeof x === 'string' && /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(x))),
  ].slice(0, 40);
}
