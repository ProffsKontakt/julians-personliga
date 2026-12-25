import 'server-only';
import type Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { SNABB } from '../anthropic';
import { marknadsfakta } from '../avanza';
import { ForLangTid } from '../forskning';
import { iTur, rubriker } from '../marknad/hamta';
import type { Papper } from '../marknad/papper';
import { papperrad } from '../marknad/tipsfraga';
import { kostnadssteg, type Steg } from '../modellpris';
import { alla, type Db } from '../repo';
import type { AlgoritmbreddRow } from '../supabase/types';
import { dagsserie } from '../teknik/hamta';
import type { Ljus } from '../teknik/verktyg.ts';
import { today } from '../utils';
import { breddlistan, breddmogna, BreddSchema, BREDDSYSTEM, breddutfall, fragorna, slaIhop, somBetyg, type Bredd, type Breddrad, type Breddsvar } from './bredd.ts';
import { vaxlingen } from './hamta';
import { HORISONTER, larandet, larandetext, TOPP } from './larande.ts';
import type { Valuta, Vaxel } from './konto.ts';
import { INDEX } from './utbud.ts';

const DYGN = 86_400_000;
const AVANZA_SAMTIDIGT = 8;
const FRAGOR_SAMTIDIGT = 12;
const PER_FRAGA_TID = 100_000;

const bredd = (r: AlgoritmbreddRow): Bredd => ({ id: r.id, dag: r.dag, rader: r.rader ?? [], utfall: { 7: r.utfall_7, 28: r.utfall_28, 84: r.utfall_84 } });

/** Alla färdiga granskningar, äldst först. */
export async function lasBredden(db: Db): Promise<Bredd[]> {
  const { data, error } = await alla<AlgoritmbreddRow>((a, till) => db.from('algoritmbredd').select('*').order('dag').order('id').range(a, till));
  if (error) throw new Error(`Den breda granskningen gick inte att läsa: ${error.message}`);
  return data.filter((r) => r.status === 'klar').map(bredd);
}

/** Skriver utfallen som blivit mätbara sedan sist. De låses, därför läses kurserna direkt från källan. */
async function matBredden(db: Db, rader: Bredd[], vaxel: Vaxel): Promise<number> {
  const idag = today();
  const nu = rader.filter((b) => breddmogna(b, idag).length > 0);
  if (nu.length === 0) return 0;
  const fran = nu[0].dag;
  const hamta = (id: string) => dagsserie(id, fran).catch((): Ljus[] => []);
  const index = await hamta(INDEX);
  const kurser = new Map(await iTur([...new Set(nu.flatMap((b) => b.rader.map((r) => r[0])))], async (id) => [id, await hamta(id)] as const, AVANZA_SAMTIDIGT));
  let skrivna = 0;
  for (const b of nu) {
    const [u7, u28, u84] = HORISONTER.map((h) => (breddmogna(b, idag).includes(h) ? breddutfall(b, h, kurser, index, vaxel, idag) : null));
    if (!u7 && !u28 && !u84) continue;
    const { error } = await db
      .from('algoritmbredd')
      .update({ ...(u7 && { utfall_7: u7 }), ...(u28 && { utfall_28: u28 }), ...(u84 && { utfall_84: u84 }) })
      .eq('id', b.id);
    if (error) throw new Error(`Utfallen gick inte att spara: ${error.message}`);
    skrivna++;
  }
  return skrivna;
}

/** En hel granskning: rubriker, frågorna i flera varv och snittet. Mäter samtidigt de gamla betygen. */
export async function granskaBrett(db: Db, anthropic: Anthropic, id: string, start: number, slut: number): Promise<object> {
  const borjan = Date.now();
  const idag = today();
  const steg: Steg[] = [];
  // Ett tidigare försök samma dag har redan kostat, och det ska inte försvinna.
  const forra = await db.from('algoritmbredd').select('kostnad').eq('id', id).maybeSingle();
  const redan = Number(forra.data?.kostnad ?? 0);
  const kostnad = () => Math.round((redan + steg.reduce((a, s) => a + s.kostnad, 0)) * 10_000) / 10_000;
  try {
    const [lista, gamla, vaxel, fakta] = await Promise.all([
      alla<Papper>((a, till) => db.from('marknad').select('*').eq('slag', 'aktie').in('valuta', ['USD', 'EUR', 'SEK']).not('poang', 'is', null).order('id').range(a, till) as never),
      lasBredden(db),
      vaxlingen(),
      marknadsfakta([]),
    ]);
    if (lista.error) throw new Error('Databasen svarade inte. Försök igen om en stund.');
    const papper = breddlistan(lista.data, (p) => p.kurs * vaxel(p.valuta as Valuta, idag), start);
    if (papper.length === 0) throw new ForLangTid('Aktierna är inte inlästa än. Öppna Köptips och vänta tills listan är klar.');

    // Ett fel i mätningen får inte stoppa dagens betyg. Utfallen går att mäta i morgon också.
    const matning = matBredden(db, gamla, vaxel).catch((e) => {
      console.error('bredd matning', e);
      return 0;
    });
    const fran = today(new Date(borjan - 30 * DYGN));
    const nytt = new Map(await iTur(papper, async (p) => [p.id, await rubriker(p.id, fran, 5).catch((): string[] => [])] as const, AVANZA_SAMTIDIGT));
    const system = `${BREDDSYSTEM}\n\nDITT FACIT\n${larandetext(larandet(somBetyg(gamla), TOPP.bred), [], 'tjugo')}`;

    const fraga = async (fragade: Papper[]): Promise<{ fragade: Papper[]; svar: Breddsvar | null }> => {
      const tid = Math.min(PER_FRAGA_TID, slut - Date.now());
      if (tid < 5_000) return { fragade, svar: null };
      try {
        const svar = await anthropic.messages.parse(
          {
            model: SNABB,
            max_tokens: 16_000,
            system,
            output_config: { effort: 'medium', format: zodOutputFormat(BreddSchema) },
            messages: [
              {
                role: 'user',
                content: `Dagens datum: ${idag}.\n\n# Marknaden\n${fakta || 'Källorna svarade inte.'}\n\n# Aktier\n${fragade
                  .map((p) => [papperrad(p, idag, true), ...(nytt.get(p.id) ?? [])].join('\n  '))
                  .join('\n')}`,
              },
            ],
          },
          { signal: AbortSignal.timeout(tid), timeout: tid, maxRetries: 4 },
        );
        steg.push(kostnadssteg('Granskningen', SNABB, svar.usage));
        return { fragade, svar: svar.parsed_output };
      } catch (e) {
        console.error('bredd fraga', e instanceof Error ? e.message : e);
        return { fragade, svar: null };
      }
    };
    const svar = await iTur(fragorna(papper, idag), fraga, FRAGOR_SAMTIDIGT);
    const rader = slaIhop(papper, svar);
    if (!rader) throw new ForLangTid('Den breda granskningen blev inte klar. Försök igen.');
    const { error } = await db.from('algoritmbredd').update({ status: 'klar', rader, modell: SNABB, kostnad: kostnad() }).eq('id', id);
    if (error) throw new Error(`Betygen gick inte att spara: ${error.message}`);
    console.info('bredd', {
      aktier: papper.length, betyg: rader.length, tysta: svar.filter((s) => !s.svar).length, fragor: svar.length,
      rubriker: [...nytt.values()].filter((r) => r.length > 0).length, matta: await matning, kostnad: kostnad(), sekunder: Math.round((Date.now() - borjan) / 1000),
    });
    return { kord: true, betyg: rader.length };
  } catch (e) {
    const { error } = await db.from('algoritmbredd').update({ status: 'fel', kostnad: kostnad() }).eq('id', id);
    if (error) console.error('bredd las', error.message);
    throw e;
  }
}

/** Dagens granskning, om den är klar. `pagar` när den körs just nu, här eller i en annan telefon. */
export async function dagensBredd(db: Db, idag: string, kortid: number): Promise<{ rader: Breddrad[] | null; pagar: boolean }> {
  const { data, error } = await db.from('algoritmbredd').select('*').eq('dag', idag).maybeSingle();
  if (error) throw new Error('Databasen svarade inte. Försök igen om en stund.');
  return { rader: data?.rader ?? null, pagar: data?.status === 'kor' && Date.now() - Date.parse(data.kors_sedan) < kortid };
}
