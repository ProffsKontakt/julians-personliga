import Anthropic from '@anthropic-ai/sdk';
import { after } from 'next/server';
import { client, errorResponse, MODEL } from '@/lib/anthropic';
import { sammanstall } from '@/lib/omvarld';
import { requireUser, supabaseServer } from '@/lib/supabase/server';
import type { Omvarldsbild } from '@/lib/types';
import { today } from '@/lib/utils';

export const runtime = 'nodejs';
export const maxDuration = 300;

/** Lämnar marginal till att spara innan funktionen stängs av. */
const BUDGET = 270_000;

interface BriefRequest {
  holdings: {
    name: string;
    ticker?: string;
    kind: string;
    share: number; // andel av portföljen, 0–1
    currency: string;
    tags: string[];
  }[];
}

const SYSTEM = `Du är en marknadsanalytiker som skriver en kort lägesbild för en
privat svensk investerare. Du har webbsökning — använd den, och bygg varje påstående
om läget på något du faktiskt hittat, inte på minnet.

Skriv på svenska. Följ EXAKT den här strukturen, inga andra rubriker:

## Läget
Två till fyra meningar om vad som faktiskt rör marknaden just nu och som berör
den här portföljen. Datum och siffror där du har dem.

## Mot dig
Vad i omvärlden som talar EMOT innehaven. Punktlista. Varje punkt: vilket innehav
eller tema det gäller, och varför. Var konkret — "räntebanan" är inte en risk,
"Riksbanken signalerar höjning i december, vilket pressar bolag X som lånar kort" är det.

## För dig
Samma sak fast medvind. Punktlista.

## Vad jag skulle titta på
Två till fyra konkreta saker. Inte "diversifiera mer" — säg vad, och varför just nu.

## Osäkerheter
Vad du INTE kunde verifiera, och var du gissar.

REGLER
- Du ger inte investeringsrådgivning. Du beskriver läget och risker. Säg aldrig
  "köp" eller "sälj" — beskriv vad som talar för och emot.
- Hittar du ingen färsk information om ett innehav: säg det, hitta inte på.
- Inga brasklappar i stil med "konsultera en rådgivare". Användaren vet det.
- Inga generiska floskler. Varje mening ska bära information.`;

export async function POST(request: Request) {
  try {
    const auth = await requireUser();
    if (!auth.ok) return auth.response;

    const body = (await request.json()) as BriefRequest;

    if (!Array.isArray(body.holdings) || body.holdings.length === 0) {
      return Response.json(
        { error: 'tom_portfolj', message: 'Lägg in minst ett innehav först.' },
        { status: 400 },
      );
    }

    const portfolio = body.holdings
      .slice(0, 40)
      .map(
        (h) =>
          `- ${h.name}${h.ticker ? ` (${h.ticker})` : ''} · ${h.kind} · ${(h.share * 100).toFixed(1)} % av portföljen · ${h.currency}${
            h.tags.length ? ` · teman: ${h.tags.join(', ')}` : ''
          }`,
      )
      .join('\n');

    const anthropic = client();
    const db = await supabaseServer();
    const jobb = skriv(anthropic, portfolio, async (bild) => {
      const { error } = await db.from('omvarldsbilder').upsert({
        user_id: auth.userId,
        text: bild.text,
        kallor: bild.kallor,
        avkortad: bild.avkortad,
        skapad: bild.skapad,
      });
      if (error) console.error('omvarldsbild', error);
      return !error;
    }).catch(async (e) =>
      e instanceof Anthropic.APIUserAbortError
        ? { error: 'for_lang_tid', message: 'Sökningen tog för lång tid och avbröts. Försök igen.' }
        : ((await errorResponse(e).json()) as { error: string; message: string }),
    );

    // Körs klart och sparas även om telefonen låses och anslutningen bryts.
    after(jobb);
    return new Response(halletVidLiv(jobb), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * Safari ger upp efter 60 sekunders tystnad. Ett mellanslag då och då håller
 * anslutningen öppen, och JSON bryr sig inte om inledande mellanslag.
 * Statuskoden är då redan skickad, så ett fel ligger i `error` i kroppen.
 */
function halletVidLiv(jobb: Promise<object>): ReadableStream<Uint8Array> {
  const kod = new TextEncoder();
  let puls: ReturnType<typeof setInterval>;
  return new ReadableStream({
    start(c) {
      c.enqueue(kod.encode(' '));
      puls = setInterval(() => c.enqueue(kod.encode(' ')), 10_000);
      void jobb.then((svar) => {
        clearInterval(puls);
        try {
          c.enqueue(kod.encode(JSON.stringify(svar)));
          c.close();
        } catch {
          // Mottagaren är borta. Lägesbilden är sparad.
        }
      });
    },
    cancel: () => clearInterval(puls),
  });
}

async function skriv(
  anthropic: Anthropic,
  portfolio: string,
  spara: (b: Omvarldsbild) => Promise<boolean>,
): Promise<{ bild: Omvarldsbild; sparad: boolean } | { error: string; message: string }> {
  const slut = Date.now() + BUDGET;
  const signal = AbortSignal.timeout(BUDGET);
  const messages: Anthropic.MessageParam[] = [
    {
      role: 'user',
      content: `Dagens datum: ${today()}.

Portfölj, i andelar:
${portfolio}

Sök upp vad som händer i omvärlden som berör de här innehaven och skriv lägesbilden.`,
    },
  ];

  // En sökande tur kan pausa. Återuppta tills modellen är klar eller tiden slut.
  const delar: Anthropic.ContentBlock[] = [];
  let stopp: Anthropic.StopReason | null;
  do {
    const svar = await anthropic.messages.create(
      {
        model: MODEL,
        max_tokens: 16000,
        system: SYSTEM,
        tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 8 }],
        messages,
      },
      { signal, timeout: BUDGET, maxRetries: 1 },
    );
    delar.push(...svar.content);
    messages.push({ role: 'assistant', content: svar.content });
    stopp = svar.stop_reason;
  } while (stopp === 'pause_turn' && slut - Date.now() > 30_000);

  if (stopp === 'refusal') {
    return { error: 'avvisad', message: 'Modellen avböjde att svara på den här frågan.' };
  }
  const { text, kallor } = sammanstall(delar);
  if (!text) {
    return { error: 'tomt_svar', message: 'Modellen returnerade ingen text. Försök igen.' };
  }
  const bild: Omvarldsbild = {
    text,
    kallor,
    avkortad: stopp !== 'end_turn',
    skapad: new Date().toISOString(),
  };
  return { bild, sparad: await spara(bild) };
}
