/*
 * Tolkarna för fondkällorna. Rena funktioner utan nätverk, så att de går att
 * testa mot sparade svar. Hämtning och cache ligger i kallor.ts.
 *
 * Regeln för alla tre: känns formatet inte igen kastas ett fel. En tom eller
 * halv lista hade sett ut som en fond utan innehav.
 */
import { inflateRawSync } from 'node:zlib';

export interface Innehavsrad {
  isin: string | null;
  namn: string;
  /** 0–1 av hela fonden. */
  andel: number;
}

export interface Fondinnehav {
  namn: string;
  kalla: 'fi' | 'danske';
  /** Dagen innehaven gäller, ÅÅÅÅ-MM-DD. */
  datum: string;
  /** Andel av hela fonden per etikett. Det som fattas upp till 1 är okänt. */
  sektorer: Record<string, number>;
  lander: Record<string, number>;
  bolag: Innehavsrad[];
  /** Andra fonder som fonden äger. */
  fonder: Innehavsrad[];
}

export interface Fondkurs {
  isin: string;
  namn: string;
  kurs: number;
  valuta: string;
  /** NAV-dagen, ÅÅÅÅ-MM-DD. */
  datum: string;
  /** Danskes interna nummer, för att hitta innehaven. */
  danskeId?: string;
}

export const RANTEPAPPER = 'Räntepapper';
export const KASSA = 'Kassa och övrigt';
export const OVRIGA_LANDER = 'Övriga länder';

const GICS: Record<string, string> = {
  '10': 'Energi',
  '15': 'Material',
  '20': 'Industri',
  '25': 'Sällanköpsvaror',
  '30': 'Dagligvaror',
  '35': 'Hälsovård',
  '40': 'Finans',
  '45': 'IT',
  '50': 'Kommunikation',
  '55': 'Kraftförsörjning',
  '60': 'Fastigheter',
};
const DANSKE_SEKTOR: Record<string, string> = {
  'Sällanköpsvaror och tjänster': 'Sällanköpsvaror',
  'Communication Services': 'Kommunikation',
  'Real estate': 'Fastigheter',
  Utilities: 'Kraftförsörjning',
  Kraftförsörjning: 'Kraftförsörjning',
};
const DANSKE_LAND: Record<string, string> = {
  Holland: 'Nederländerna',
  'Hong Kong': 'Hongkong',
  Övriga: OVRIGA_LANDER,
};

const landnamn = new Intl.DisplayNames(['sv'], { type: 'region' });
export function land(kod: string): string | null {
  if (!/^[A-Z]{2}$/.test(kod)) return null;
  if (kod === 'HK') return 'Hongkong';
  const namn = landnamn.of(kod);
  return namn && namn !== kod ? namn : null;
}
export const sektor = (kod: string): string | null => GICS[kod] ?? null;

const avkoda = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
const ren = (s: string) => avkoda(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const tal = (s: string) => Number(s.replace(/[\s.]/g, '').replace(',', '.'));
/** 30.10.2026 → 2026-10-30 */
const iso = (s: string) => s.split('.').reverse().join('-');
const plus = (o: Record<string, number>, k: string, v: number) => {
  o[k] = (o[k] ?? 0) + v;
};

/* ------------------------------------------------------------------ */
/* Finansinspektionen: en zip per kvartal, en XML per fond             */
/* ------------------------------------------------------------------ */

/** Zipfilens innehåll, en fil i taget. Hela arkivet är över 100 MB uppackat. */
export function* zipfiler(buf: Buffer): Generator<{ namn: string; las: () => string }> {
  let slut = buf.length - 22;
  while (slut >= 0 && buf.readUInt32LE(slut) !== 0x06054b50) slut--;
  if (slut < 0) throw new Error('Filen från Finansinspektionen är inte en zip.');
  const antal = buf.readUInt16LE(slut + 10);
  let p = buf.readUInt32LE(slut + 16);
  for (let i = 0; i < antal; i++) {
    const metod = buf.readUInt16LE(p + 10);
    const storlek = buf.readUInt32LE(p + 20);
    const [n, extra, kommentar] = [28, 30, 32].map((o) => buf.readUInt16LE(p + o));
    const start = buf.readUInt32LE(p + 42);
    yield {
      namn: buf.toString('utf8', p + 46, p + 46 + n),
      las: () => {
        const fran = start + 30 + buf.readUInt16LE(start + 26) + buf.readUInt16LE(start + 28);
        const data = buf.subarray(fran, fran + storlek);
        return (metod === 0 ? data : inflateRawSync(data, { maxOutputLength: 50e6 })).toString('utf8');
      },
    };
    p += 46 + n + extra + kommentar;
  }
}

const falt = (xml: string, namn: string) =>
  avkoda(xml.match(new RegExp(`<${namn}>([^<]*)</${namn}>`))?.[1] ?? '').trim();

export function tolkaFiHuvud(xml: string): { isin: string; namn: string } {
  return { isin: falt(xml, 'Fond_ISIN-kod'), namn: falt(xml, 'Fond_namn') };
}

export interface FiRad extends Innehavsrad {
  slag: 'aktie' | 'ranta' | 'fond' | 'ovrigt';
  land: string;
  sektor: string;
}

export function fiRader(xml: string): FiRad[] {
  return [...xml.matchAll(/<FinansielltInstrument>([\s\S]*?)<\/FinansielltInstrument>/g)].map(([, r]) => {
    const typ = falt(r, 'Tillgångsslag_enligt_LVF_5_kap');
    return {
      isin: falt(r, 'ISIN-kod_instrument') || null,
      namn: falt(r, 'Instrumentnamn'),
      andel: Number(falt(r, 'Andel_av_fondförmögenhet_instrument') || 0) / 100,
      land: falt(r, 'Landkod_Emittent'),
      sektor: falt(r, 'Branschkod_instrument'),
      // Räntepapper anges i nominellt belopp, aktier i antal.
      slag:
        typ === 'Fondandel'
          ? 'fond'
          : typ === 'Penningmarknadsinstrument'
            ? 'ranta'
            : typ !== 'ÖverlåtbartVärdepapper'
              ? 'ovrigt'
              : Number(falt(r, 'Nominellt_belopp') || 0) > 0 && !Number(falt(r, 'Antal') || 0)
                ? 'ranta'
                : 'aktie',
    };
  });
}

export function tolkaFi(xml: string): Fondinnehav {
  const datum = falt(xml, 'Kvartalsslut');
  const { namn } = tolkaFiHuvud(xml);
  const rader = fiRader(xml);
  if (!datum || !namn || rader.length === 0) throw new Error('Okänt format från Finansinspektionen.');

  const ut: Fondinnehav = { namn, kalla: 'fi', datum, sektorer: {}, lander: {}, bolag: [], fonder: [] };
  for (const r of rader) {
    const rad = { isin: r.isin, namn: r.namn, andel: r.andel };
    if (r.slag === 'fond') ut.fonder.push(rad);
    if (r.slag === 'fond' || r.slag === 'ovrigt') continue;
    const l = land(r.land);
    if (l) plus(ut.lander, l, r.andel);
    const s = r.slag === 'ranta' ? RANTEPAPPER : sektor(r.sektor);
    if (s) plus(ut.sektorer, s, r.andel);
    if (r.slag === 'aktie') ut.bolag.push(rad);
  }
  const formogenhet = Number(falt(xml, 'Fondförmögenhet'));
  const kassa = formogenhet > 0 ? Number(falt(xml, 'Likvida_medel') || 0) / formogenhet : 0;
  if (kassa > 0) {
    plus(ut.sektorer, KASSA, kassa);
    plus(ut.lander, KASSA, kassa);
  }
  return ut;
}

/* ------------------------------------------------------------------ */
/* Danske Invest: Luxemburgfonder, finns inte hos Finansinspektionen    */
/* ------------------------------------------------------------------ */

export function tolkaDanskeLista(html: string): Fondkurs[] {
  const ut: Fondkurs[] = [];
  for (const del of html.split(/<tr[^>]*? id="(?=\d+" class="table-data product-element)/).slice(1)) {
    const familj = ren(del.match(/property-header[^>]*>([^<]*)</)?.[1] ?? '');
    const namn = ren(del.match(/headline-text[^>]*>([^<]*)</)?.[1] ?? '');
    const isin = del.match(/class="hide">([A-Z]{2}[A-Z0-9]{9}\d)</)?.[1];
    const valuta = del.match(/>([A-Z]{3})<\/td>/)?.[1];
    // Datumcellen och kursen direkt efter den.
    const k = del.match(/(\d\d\.\d\d\.\d{4})<\/td>\s*<td[^>]*>(?:<span[^>]*>[^<]*<\/span>)*\s*([\d.\s]+,\d+)/);
    if (!isin || !valuta || !k) continue;
    ut.push({
      isin,
      namn: `${familj} ${namn}`.trim(),
      kurs: tal(k[2]),
      valuta,
      datum: iso(k[1]),
      danskeId: del.match(/^\d+/)![0],
    });
  }
  if (ut.length === 0) throw new Error('Okänt format från Danske Invest.');
  return ut;
}

export function tolkaDanskeFordelning(xml: string): Record<string, number> {
  const ut: Record<string, number> = {};
  for (const [, etikett, v] of xml.matchAll(/<set label="([^"]*)" value="([\d.]+)"/g)) {
    plus(ut, avkoda(etikett).trim(), Number(v) / 100);
  }
  return ut;
}

export function tolkaDanske(
  namn: string,
  sida: string,
  sektorXml: string,
  landXml: string,
  slagXml: string,
): Fondinnehav {
  const datum = sida.match(/Fondinnehav\s+per\s+(\d\d\.\d\d\.\d{4})/)?.[1];
  const lander = tolkaDanskeFordelning(landXml);
  const aktiesektorer = tolkaDanskeFordelning(sektorXml);
  const slag = tolkaDanskeFordelning(slagXml);
  const summa = Object.values(lander).reduce((a, b) => a + b, 0);
  if (!datum || Math.abs(summa - 1) > 0.03) throw new Error('Okänt format från Danske Invest.');

  const ut: Fondinnehav = {
    namn,
    kalla: 'danske',
    datum: iso(datum),
    sektorer: {},
    lander: {},
    bolag: [],
    fonder: [],
  };
  for (const [l, a] of Object.entries(lander)) plus(ut.lander, DANSKE_LAND[l] ?? l, a);

  // Sektortalen gäller bara aktiedelen. Utan den andelen går de inte att
  // räkna om till hela fonden, och då är sektorn okänd.
  const aktier = slag.Aktier ?? 0;
  for (const [s, a] of Object.entries(aktiesektorer)) {
    if (s !== 'Övriga') plus(ut.sektorer, DANSKE_SEKTOR[s] ?? s, a * aktier);
  }
  if (slag.Obligationer) plus(ut.sektorer, RANTEPAPPER, slag.Obligationer);
  if (slag.Övriga) plus(ut.sektorer, KASSA, slag.Övriga);

  for (const [, tr] of sida.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const c = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(([, x]) =>
      ren(x.replace(/<span class="hide">[\s\S]*?<\/span>/g, '')),
    );
    if (c.length !== 6 || !/^[\d,]+ ?%$/.test(c[1]) || !/^[A-Z]{2}\w{10}$/.test(c[5])) continue;
    const rad = { isin: c[5], namn: c[0], andel: tal(c[1].replace('%', '')) / 100 };
    if (c[2] === 'Aktier') ut.bolag.push(rad);
    if (c[2] === 'Fonder') ut.fonder.push(rad);
  }
  return ut;
}

/* ------------------------------------------------------------------ */
/* Swedbank Robur: kurslistan ligger som JSON inuti sidan               */
/* ------------------------------------------------------------------ */

export function tolkaRobur(html: string): Fondkurs[] {
  const ut = new Map<string, Fondkurs>();
  const text = html.replace(/\\"/g, '"');
  const monster =
    /"name":"([^"]*)","legalName":"[^"]*","isin":"([A-Z0-9]{12})","currency":"([A-Z]{3})"[^{}]*?"closePrice":([\d.]+),"closePriceDate":"(\d{4}-\d\d-\d\d)/g;
  for (const [, namn, isin, valuta, kurs, datum] of text.matchAll(monster)) {
    ut.set(isin, { isin, namn: namn.replace(/\\u0026/g, '&'), kurs: Number(kurs), valuta, datum });
  }
  if (ut.size === 0) throw new Error('Okänt format från Swedbank Robur.');
  return [...ut.values()];
}

/* ------------------------------------------------------------------ */
/* Namn                                                                */
/* ------------------------------------------------------------------ */

/** Fondens namn utan andelsklass. Alla klasser av en fond äger samma saker. */
export function fondstam(namn: string): string {
  return namn
    .toLowerCase()
    .replace(/,? (class|klass|kl\.?) .*$/, '')
    .replace(/ \(?[a-z]{1,2}\)?( (sek|eur|usd|nok|dkk))?$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const ord = (s: string) =>
  s
    // Bankernas förkortningar skrivs ihop: "SmåbolagSA", "HorisBala".
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

function delfoljd(kort: string, langt: string): boolean {
  if (kort[0] !== langt[0]) return false;
  let i = 0;
  for (const c of langt) if (c === kort[i]) i++;
  return i === kort.length;
}

/**
 * Hur väl en sökning träffar ett namn, 0 = inte alls. Varje sökord måste
 * träffa. Med `forkortat` räcker "Swedb Rob Glb T" för Swedbank Robur
 * Global Trends, vilket är så fonderna heter i bankernas appar.
 */
export function traff(fraga: string, namn: string, forkortat = false): number {
  const sok = ord(fraga);
  const mal = ord(namn);
  const initialer = mal.map((o) => o[0]).join('');
  if (sok.length === 0) return 0;
  let poang = 0;
  const traffade = new Set<number>();
  for (const s of sok) {
    const basta = mal
      .map((m, i) => ({
        i,
        p: m === s ? 4 : m.startsWith(s) ? 3 : forkortat && s.length > 1 && delfoljd(s, m) ? 1 : 0,
      }))
      .sort((a, b) => b.p - a.p || Number(traffade.has(a.i)) - Number(traffade.has(b.i)))[0];
    const start = forkortat && s.length > 1 ? initialer.indexOf(s) : -1;
    if (start >= 0 && (basta?.p ?? 0) < 3) {
      poang += 2;
      for (let i = start; i < start + s.length; i++) traffade.add(i);
    } else if (basta?.p) {
      poang += basta.p;
      traffade.add(basta.i);
    } else return 0;
  }
  // Ord i namnet som sökningen inte nämnt drar ner, så närmaste namn kommer först.
  return poang / sok.length + 1 / (1 + mal.length - traffade.size);
}
