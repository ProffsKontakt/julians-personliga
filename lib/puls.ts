import 'server-only';
import { after } from 'next/server';
import { errorResponse } from './anthropic';
import { Avvisad, ForLangTid } from './forskning';

/** Ett jobb på minuter: görs klart även om mottagaren försvinner, och felet blir läsbart. */
export function jsonMedPuls(jobb: Promise<object>): Response {
  const klart = jobb.catch(async (e): Promise<object> => {
    if (e instanceof ForLangTid) return { error: 'for_lang_tid', message: e.message };
    if (e instanceof Avvisad) return { error: 'avvisad', message: e.message };
    return (await errorResponse(e).json()) as object;
  });
  after(klart);
  return new Response(halletVidLiv(klart), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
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
          // Mottagaren är borta. Svaret är sparat.
        }
      });
    },
    cancel: () => clearInterval(puls),
  });
}
