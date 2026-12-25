import 'server-only';
import type Anthropic from '@anthropic-ai/sdk';
import { after } from 'next/server';
import { Svarssamlare, type Strangrad } from './analys/svar';
import { errorResponse, MODEL } from './anthropic';

/* Svar som strömmas till telefonen: en rad JSON i taget, klart även om den låses. */

export type Las = (rad: Strangrad) => void;

/** Kör jobbet, strömmar raderna det skriver och låter det bli klart fast mottagaren gått. */
export function stromsvar(jobba: (ut: Las) => Promise<void>): Response {
  let ut: Las = () => {};
  const jobb = jobba((rad) => ut(rad)).catch(async (e): Promise<void> => {
    const { message } = (await errorResponse(e).json()) as { message: string };
    ut({ t: 'fel', message });
  });
  after(jobb);
  return new Response(
    strom((las) => (ut = las), jobb),
    { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } },
  );
}

/** Pulsen håller Safari kvar medan modellen tänker. */
function strom(lyssna: (las: Las) => void, jobb: Promise<void>): ReadableStream<Uint8Array> {
  const kod = new TextEncoder();
  let puls: ReturnType<typeof setInterval>;
  return new ReadableStream({
    start(c) {
      const las: Las = (rad) => {
        try {
          c.enqueue(kod.encode(`${JSON.stringify(rad)}\n`));
        } catch {
          // Mottagaren är borta. Svaret sparas ändå.
        }
      };
      lyssna(las);
      las({ t: 'puls' });
      puls = setInterval(() => las({ t: 'puls' }), 10_000);
      void jobb.then(() => {
        clearInterval(puls);
        try {
          c.close();
        } catch {
          // Redan stängd.
        }
      });
    },
    cancel: () => clearInterval(puls),
  });
}

interface Uppdrag {
  system: string;
  messages: Anthropic.MessageParam[];
  effort: 'low' | 'medium';
  /** Högsta antalet webbsökningar. */
  sokningar: number;
  /** Klockslaget i ms då svaret avbryts. */
  slut: number;
  /** Så lång måste texten vara för att visas om tiden tar slut. */
  minst: number;
}

/** Frågar modellen, återupptar pausade turer och skickar texten vidare medan den skrivs. */
export async function fragaModellen(anthropic: Anthropic, u: Uppdrag, ut: Las) {
  const messages = [...u.messages];
  const samlare = new Svarssamlare();
  let sokt = 0;
  for (;;) {
    const signal = AbortSignal.timeout(Math.max(u.slut - Date.now(), 1));
    const strom = anthropic.messages.stream(
      {
        model: MODEL,
        max_tokens: 16_000,
        system: u.system,
        output_config: { effort: u.effort },
        tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: Math.max(u.sokningar - sokt, 1) }],
        messages,
      },
      { signal, maxRetries: 1 },
    );
    try {
      for await (const h of strom) for (const rad of samlare.ta(h)) ut(rad);
      const svar = await strom.finalMessage();
      if (svar.stop_reason === 'refusal') throw new Error('Modellen avböjde att svara på den här frågan.');
      sokt += svar.usage.server_tool_use?.web_search_requests ?? 0;
      if (svar.stop_reason !== 'pause_turn') {
        return { text: samlare.text, kallor: samlare.kallor, sokt, avkortad: svar.stop_reason === 'max_tokens' };
      }
      messages.push({ role: 'assistant', content: svar.content });
    } catch (e) {
      if (!signal.aborted) throw e;
      // Tiden tog slut. Det som hann skrivas är riktigt och visas, om det är något att läsa.
      if (samlare.text.length < u.minst) throw new Error('Svaret tog för lång tid och avbröts. Försök igen.');
      return { text: samlare.text, kallor: samlare.kallor, sokt, avkortad: true };
    }
  }
}
