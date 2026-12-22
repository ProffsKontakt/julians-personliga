/**
 * Tal så som de skrivs på svenska.
 *
 * Reglerna är skrivna för att aldrig gissa tyst:
 *  - mellanrum (även hårda) är tusentalsavgränsare: "1 250" → 1250
 *  - komma är decimaltecken: "82,5" → 82.5
 *  - punkt är decimaltecken när den är ensam: "82.5" → 82.5
 *  - punkt är tusental när det finns ett komma eller flera punkter:
 *    "1.250,50" → 1250.5, "1.250.000" → 1250000
 *  - "1.250" kan betyda både 1250 och 1,25. Då blir svaret `undefined`, och
 *    formuläret ber om ett förtydligande.
 *
 * `parseFloat` används aldrig på det en människa skrivit: den läser "1 250"
 * som 1 och är nöjd med det.
 */
export function tolkaTal(text: string): number | undefined {
  // \s täcker även hårt mellanslag och smalt hårt mellanslag (Intl:s tusental).
  const s = text.trim().replace(/−/g, '-');
  if (s === '') return undefined;

  // Mellanrum godtas bara som riktiga tusentalsgrupper; "12 5" är ett skrivfel.
  let t = s;
  if (/\s/.test(s)) {
    if (!/^-?\d{1,3}(\s\d{3})+([,.]\d*)?$/.test(s)) return undefined;
    t = s.replace(/\s/g, '');
    return Number(t.replace(',', '.'));
  }

  if (/^-?\d{1,3}(\.\d{3})+,\d*$/.test(t) || /^-?\d{1,3}(\.\d{3}){2,}$/.test(t)) {
    return Number(t.replace(/\./g, '').replace(',', '.'));
  }
  if (/^-?[1-9]\d{0,2}\.\d{3}$/.test(t)) return undefined;
  if (!/^-?(\d+([,.]\d*)?|[,.]\d+)$/.test(t)) return undefined;
  return Number(t.replace(',', '.'));
}

/** Ett tal som text i ett inmatningsfält: decimalkomma, inga tusental. */
export function talTillText(value: number): string {
  return String(value).replace('.', ',');
}
