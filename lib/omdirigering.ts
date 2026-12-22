const BAS = 'http://intern.invalid';

/**
 * Släpper bara igenom sökvägar inom appen; allt annat blir startsidan.
 *
 * Att titta på de första tecknen räcker inte. Webbläsaren läser "\" som "/"
 * och kastar tabbar och radbrytningar, så "/\exempel.se" leder ut från appen
 * trots att det börjar med ett enda snedstreck. Därför får samma tolk som
 * webbläsaren använder avgöra vart adressen faktiskt leder.
 */
export function internSokvag(next: string | null | undefined): string {
  if (!next?.startsWith('/')) return '/';
  try {
    const url = new URL(next, BAS);
    const mal = url.pathname + url.search + url.hash;
    // "/.//exempel.se" normaliseras till "//exempel.se", som också leder ut.
    return url.origin === BAS && !mal.startsWith('//') ? mal : '/';
  } catch {
    return '/';
  }
}
