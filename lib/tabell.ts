/** Tabelltext in och ut: CSV-filer och celler klistrade ur Excel eller Numbers. */

/** Avgränsaren är den som förekommer mest i första raden, utanför citattecken. */
function avgransare(text: string): string {
  const rad = text.replace(/"[^"]*"/g, '').split(/\r?\n/, 1)[0];
  const antal = (t: string) => rad.split(t).length;
  return ['\t', ';', ','].reduce((a, b) => (antal(b) > antal(a) ? b : a));
}

/** Rader med celler. Helt tomma rader faller bort, men radnumret följer med. */
export function tolkaTabell(text: string): { nr: number; celler: string[] }[] {
  const t = text.replace(/^\uFEFF/, '');
  const skilj = avgransare(t);
  const rader: { nr: number; celler: string[] }[] = [];
  let celler: string[] = [];
  let cell = '';
  let citat = false;
  let nr = 1;
  const slutRad = () => {
    celler.push(cell.trim());
    if (celler.some(Boolean)) rader.push({ nr, celler });
    celler = [];
    cell = '';
    nr++;
  };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (citat) {
      if (c !== '"') cell += c;
      else if (t[i + 1] === '"') cell += t[++i];
      else citat = false;
    } else if (c === '"' && cell.trim() === '') {
      citat = true;
      cell = '';
    } else if (c === skilj) {
      celler.push(cell.trim());
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      slutRad();
    } else cell += c;
  }
  slutRad();
  return rader;
}

/** Excel på Windows sparar ofta CSV i windows-1252. Fel tolkat blir å, ä och ö skräp. */
export function lasText(data: ArrayBuffer): string {
  const b = new Uint8Array(data);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(data);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    return new TextDecoder('windows-1252').decode(data);
  }
}

/** CSV som svensk Excel öppnar rätt: semikolon, decimalkomma och BOM. */
export function tillCsv(rader: (string | number | undefined)[][]): string {
  const cell = (v: string | number | undefined) => {
    if (typeof v === 'number') return String(v).replace('.', ',');
    // En cell som börjar så här körs annars som formel.
    const s = /^[=+\-@\t\r]/.test(v ?? '') ? `'${v}` : (v ?? '');
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + rader.map((r) => r.map(cell).join(';')).join('\r\n');
}
