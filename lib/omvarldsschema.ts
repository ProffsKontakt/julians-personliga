import { z } from 'zod';

/*
 * Omvärldsbildens form. Allt är fasta fält, så att vyn kan visa vad som väger
 * tyngst i stället för en vägg av text. `null` betyder att uppgiften saknas.
 */

const Kallor = z.array(z.number()).describe('Numren i källistan som påståendet vilar på. Tom lista om inget passar.');

export const OmvarldSchema = z.object({
  laget: z.string().describe('Tre till fem meningar om vad som faktiskt styr marknaden nu, med siffror och datum.'),
  andrat: z
    .string()
    .nullable()
    .describe('Vad som ändrats sedan den förra bilden, och om något den varnade för har hänt. Null utan en förra bild.'),
  drivkrafter: z
    .array(
      z.object({
        rubrik: z.string().describe('Högst åtta ord. Säger vad som händer, inte bara ämnet.'),
        riktning: z.enum(['medvind', 'motvind', 'blandat']).describe('För den här portföljen.'),
        styrka: z.enum(['stor', 'mattlig', 'liten']),
        orsak: z.string().describe('Kedjan: vad som hänt, varför det påverkar, och hur mycket. Två till fyra meningar.'),
        innehav: z.array(z.string()).describe('Namnen på innehaven som berörs, exakt som i portföljen.'),
        prisat: z.string().describe('Vad marknaden redan räknar med, och vad som skulle överraska.'),
        kallor: Kallor,
      }),
    )
    .describe('Fyra till sju, viktigast för portföljen först.'),
  scenarier: z
    .array(
      z.object({
        namn: z.string().describe('Två till fem ord.'),
        sannolikhet: z.enum(['troligast', 'mojligt', 'svans']),
        vad: z.string(),
        portfoljen: z.string().describe('Vad som händer med portföljen: vilka innehav som tjänar och förlorar.'),
        tecken: z.string().describe('En händelse eller siffra som visar att det är på väg dit.'),
      }),
    )
    .describe('Exakt tre för de kommande sex till tolv månaderna: ett troligast, ett möjligt och en svansrisk.'),
  innehav: z
    .array(
      z.object({
        namn: z.string().describe('Exakt som i portföljen.'),
        lage: z.enum(['starkt', 'neutralt', 'svagt']),
        varfor: z.string(),
        bevaka: z.string().describe('Nästa rapport, beslut eller nivå som avgör.'),
      }),
    )
    .describe('De största innehaven, högst åtta.'),
  handla: z
    .array(
      z.object({
        vad: z.string().describe('En åtgärd som går att utföra, eller att låta bli. Börjar med ett verb.'),
        varfor: z.string(),
        nar: z.string().describe('Datum, nivå eller händelse som avgör när.'),
        emot: z.string().describe('Det bästa argumentet mot åtgärden.'),
        kallor: Kallor,
      }),
    )
    .describe('En till fyra. Att inget behöver göras är ett giltigt svar, säg det då.'),
  kalender: z
    .array(z.object({ datum: z.string().describe('ÅÅÅÅ-MM-DD'), handelse: z.string(), varfor: z.string() }))
    .describe('Kommande daterade händelser som kan flytta portföljen, högst åtta. Bara datum som finns i underlaget.'),
  osakert: z.array(z.string()).describe('Högst tre: det som är oklart i själva läget och som kan ändra bilden.'),
});

export type Omvarldsinnehall = z.infer<typeof OmvarldSchema>;
