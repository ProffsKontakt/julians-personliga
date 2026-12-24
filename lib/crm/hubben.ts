import { z } from 'zod';
import { PRODUKTER } from '../types.ts';

/**
 * Hubben: bolagets eget system. Den äger sina affärer och månadssummor, och
 * appen hämtar dem hela varje gång.
 *
 *  1. Synken är idempotent. Samma id träffar samma rad, och det som försvunnit
 *     ur hubben försvinner här. Allt skrivs i ett anrop, eller inget.
 *  2. Appen ändrar aldrig en rad från hubben. Gränssnittet låser dem.
 *  3. Det hubben inte vet lämnas okänt, aldrig gissat.
 *  4. Nyckeln stannar på servern.
 *  5. Ett svar som inte går att tolka helt avvisas helt.
 */

const DAG = z.iso.date();
const BELOPP = z.number().min(0).max(1e11);
const OPPNA = ['lead', 'offert', 'forhandling'];

const TEXT = z.string().min(1).max(300);

const innehall = z.object({
  produkter: z.array(z.enum(PRODUKTER)).min(1).max(PRODUKTER.length),
  batteri: z.object({ marke: TEXT, modell: TEXT.nullable(), kwh: z.number().positive().max(1e4).nullable() }).nullable(),
  paneler: z.number().positive().max(1e5).nullable(),
  rader: z.array(z.object({ kategori: TEXT, namn: TEXT, antal: z.number().positive().max(1e6) })).max(100),
});

const kostnad = z.object({
  material: BELOPP,
  arbete: BELOPP,
  material_faktura: z.boolean(),
  arbete_faktura: z.boolean(),
});

const affar = z
  .object({
    id: z.string().min(1).max(100),
    kund: z.string().min(1).max(300),
    titel: z.string().min(1).max(300),
    status: z.enum(['lead', 'offert', 'forhandling', 'vunnen', 'fakturerad', 'forlorad']),
    belopp: BELOPP,
    rorlig_kostnad: BELOPP.nullable(),
    oppnad: DAG,
    stangd: DAG.nullable(),
    ungefar: z.boolean(),
    // Saknas i svar från en äldre hubb. Då är de okända, inte fel.
    saljare: TEXT.nullish(),
    kalla: TEXT.nullish(),
    innehall: innehall.nullish(),
    kostnad: kostnad.nullish(),
  })
  .refine((a) => OPPNA.includes(a.status) === (a.stangd === null))
  .refine((a) => a.stangd === null || a.stangd >= a.oppnad);

const svar = z.object({
  version: z.literal(1),
  affarer: z
    .array(affar)
    .min(1)
    .max(20_000)
    .refine((l) => new Set(l.map((a) => a.id)).size === l.length),
  manader: z
    .array(
      z.object({
        manad: z.string().regex(/^2\d{3}-(0[1-9]|1[0-2])$/),
        fasta: BELOPP,
        loner: BELOPP,
        leads: BELOPP,
        pagaende: z.boolean(),
      }),
    )
    .min(1)
    .max(600)
    .refine((l) => new Set(l.map((m) => m.manad)).size === l.length),
});

/** Månadens tre summor och kategorin var och en hamnar i. */
const SUMMOR = [
  ['fasta', 'ovrigt', 'Fasta kostnader'],
  ['loner', 'loner', 'Löner med arbetsgivaravgift'],
  ['leads', 'marknadsforing', 'Köpta leads'],
] as const;

/** Raderna som skrivs till databasen. Kastar om något i svaret inte stämmer. */
export function tolkaHubben(kropp: unknown) {
  const { affarer, manader } = svar.parse(kropp);
  return {
    affarer: affarer.map((a) => ({
      extern_id: a.id,
      kund: a.kund,
      titel: a.titel,
      status: a.status,
      varde: a.belopp,
      // Kolumnen kräver ett tal. Vyerna frågar `kostnadOkand()` innan de visar TB.
      rorlig_kostnad: a.rorlig_kostnad ?? 0,
      kostnad_okand: a.rorlig_kostnad === null,
      kostnad: a.kostnad ?? null,
      oppnad: a.oppnad,
      stangd: a.stangd,
      saljare: a.saljare ?? null,
      kalla: a.kalla ?? null,
      innehall: a.innehall ?? null,
      note: a.ungefar ? 'Stängningsdatumet är uppskattat.' : null,
    })),
    kostnader: manader.flatMap((m) =>
      SUMMOR.map(([falt, kategori, text]) => ({
        extern_id: `${m.manad}:${falt}`,
        manad: m.manad,
        kategori,
        belopp: m[falt],
        note: m.pagaende ? `${text}, till och med hämtningsdagen` : text,
      })),
    ),
  };
}

export type Hubbrader = ReturnType<typeof tolkaHubben>;

/** Ett fel med en text som går att visa. */
export class HubbFel extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

/**
 * Hämtar och tolkar hela svaret. Bara på servern.
 *
 * Kräver att sessionen visat en tvåfaktorskod. Ett gissat lösenord ska aldrig
 * räcka för att nå ett annat system än det här.
 */
export async function hamtaHubben({ medKod }: { medKod: boolean }): Promise<Hubbrader> {
  if (!medKod) {
    throw new HubbFel('Slå på tvåfaktor under Konto först. Hubben går inte att nå med bara lösenordet.', 403);
  }
  const adress = process.env.HUBB_URL;
  const nyckel = process.env.HUBB_NYCKEL;
  if (!adress || !nyckel) {
    throw new HubbFel('Hubben är inte inkopplad. HUBB_URL och HUBB_NYCKEL saknas i Vercel.', 503);
  }
  if (!/^(https:\/\/|http:\/\/localhost:)/.test(adress)) {
    throw new HubbFel('HUBB_URL måste börja med https://.', 503);
  }

  let res: Response;
  try {
    res = await fetch(adress, {
      headers: { Authorization: `Bearer ${nyckel}`, Accept: 'application/json' },
      cache: 'no-store',
      // Nyckeln ska aldrig följa med någon annanstans.
      redirect: 'error',
      signal: AbortSignal.timeout(50_000),
    });
  } catch (e) {
    console.error('hubben', e instanceof Error ? e.name : e);
    throw new HubbFel('Hubben svarar inte just nu. Försök igen om en stund.');
  }
  if (res.status === 401 || res.status === 403) {
    throw new HubbFel('Hubben godtog inte nyckeln. HUBB_NYCKEL måste vara samma som i hubben.');
  }
  if (!res.ok) {
    console.error('hubben', res.status);
    throw new HubbFel(
      res.status === 503
        ? 'Nyckeln saknas i hubben eller är kortare än 32 tecken.'
        : `Hubben svarade med fel (${res.status}).`,
    );
  }
  try {
    return tolkaHubben(await res.json());
  } catch (e) {
    // Bara var felet sitter. Kundnamn och belopp hör inte hemma i loggen.
    console.error('hubben', e instanceof z.ZodError ? e.issues.slice(0, 5).map((i) => i.path.join('.')) : 'ej JSON');
    throw new HubbFel('Hubbens svar gick inte att tolka. Inget har ändrats här.');
  }
}
