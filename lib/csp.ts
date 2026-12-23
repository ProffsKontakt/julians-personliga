/**
 * Content Security Policy. Sessionen ligger i en kaka som skript kan läsa, så
 * ett enda insmuget skript hade räckt för att ta över kontot. Därför körs bara
 * skript med den här förfrågans engångskod, och data kan bara skickas till oss
 * själva och Supabase.
 */
export function csp(nonce: string, supabaseUrl: string | undefined, dev: boolean): string {
  const db = supabaseUrl ? ` ${new URL(supabaseUrl).origin}` : '';
  return [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    // React och Konsta sätter style-attribut, och de kan inte bära en nonce.
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob:${db}`,
    `connect-src 'self'${db}`,
    `object-src 'none'`,
    `base-uri 'none'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ].join('; ');
}
