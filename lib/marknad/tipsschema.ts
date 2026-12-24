import { z } from 'zod';

/* Köptipsens form. Siffror om pappret står aldrig här: dem visar appen själv, ur databasen. */

const Tips = z.object({
  id: z.string().describe('Id:t från kandidatlistan, exakt.'),
  overtygelse: z.enum(['hog', 'medel', 'lag']),
  tes: z.string().describe('Varför just detta, just nu, i en eller två meningar.'),
  skal: z.array(z.string()).describe('Två till fyra konkreta skäl med siffror ur underlaget.'),
  roll: z.string().describe('Vad det tillför portföljen som den saknar i dag.'),
  risker: z.array(z.string()).describe('Två till tre risker som är verkliga för just det här pappret.'),
  andrar: z.string().describe('Något som går att se, med siffra eller datum, som gör att tipset inte längre gäller.'),
  sa: z.string().describe('Hur köpet görs: allt på en gång eller uppdelat, och vad som ska inväntas.'),
  andel: z.number().describe('Högsta rimliga andel av hela portföljen, i procent.'),
  kallor: z.array(z.number()).describe('Numren i källistan. Tom lista om inget passar.'),
});

export const TipsSchema = z.object({
  sammanfattning: z
    .string()
    .describe('Två till fyra meningar: vad portföljen behöver mest nu, och hur tipsen svarar på det.'),
  tips: z.array(Tips).describe('Noll till fem, starkast först. Hellre två bra än fem halvbra.'),
  avstod: z
    .array(z.object({ namn: z.string(), varfor: z.string() }))
    .describe('Högst fyra kandidater som såg bra ut på siffrorna men föll, och varför.'),
});

export type Tipssvar = z.infer<typeof TipsSchema>;
export type Tipsinnehall = Omit<Tipssvar['tips'][number], 'id'> & {
  kallista: { titel: string; url: string }[];
  /** Gäller hela omgången och är lika för alla tips i den. */
  omgang: { sammanfattning: string; avstod: Tipssvar['avstod']; avkortad: boolean };
};

/** Taket per papper. Modellen får föreslå mindre, aldrig mer. */
export const TAK = { fond: 30, aktie: 5 } as const;
