/**
 * Avgör om en session måste ange sin tvåfaktorskod innan den släpps in.
 *
 * `factors` ska komma från `getUser()`, alltså från Supabase. Kakans egen kopia
 * av användaren kan klienten ha skrivit om. Token är däremot säker att läsa
 * här: `getUser()` har just låtit Supabase kontrollera samma token.
 */
export function behoverKod(
  factors: { status: string }[] | undefined,
  accessToken: string | undefined,
): boolean {
  if (!factors?.some((f) => f.status === 'verified')) return false;
  return !harKod(accessToken);
}

/** Har sessionen visat en tvåfaktorskod? Samma krav på token som ovan. */
export function harKod(accessToken: string | undefined): boolean {
  return aal(accessToken) === 'aal2';
}

function aal(token: string | undefined): string | undefined {
  try {
    const del = token!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(del)).aal;
  } catch {
    return undefined;
  }
}
