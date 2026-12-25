import Anthropic from '@anthropic-ai/sdk';

/** Modellen hela hubben använder. Ett ställe att byta på. */
export const MODEL = 'claude-opus-5';
/** Algoritmens beslut. Ett enda anrop per omgång, så här lönar det sig att ha den starkaste. */
export const BESLUT = 'claude-opus-5-6';
/** Den billigaste, för små sysslor och för att läsa mycket text som något annat sedan prövar. */
export const SNABB = 'claude-haiku-5-5';

export class MissingKeyError extends Error {
  constructor() {
    super('ANTHROPIC_API_KEY saknas');
    this.name = 'MissingKeyError';
  }
}

/** Namnet på en workspace, eller citattecken runt id:t, är inte ett id. */
function workspaceUrMiljon(): string | null {
  const id = process.env.ANTHROPIC_WORKSPACE_ID?.trim() ?? '';
  return /^wrkspc_[A-Za-z0-9]+$/.test(id) ? id : null;
}

export function client(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) throw new MissingKeyError();

  /*
   * En nyckel för hela organisationen måste säga vilken workspace den gäller, i
   * huvudet anthropic-workspace-id. En nyckel för en enda workspace behöver det
   * inte, men skickas ett ogiltigt id avvisas även den. Därför skickas bara
   * något som ser ut som ett id.
   */
  const workspaceId = workspaceUrMiljon();

  return new Anthropic(
    workspaceId ? { defaultHeaders: { 'anthropic-workspace-id': workspaceId } } : undefined,
  );
}

/** Enhetligt felsvar så att klienten slipper gissa vad som gick fel. */
export function errorResponse(error: unknown): Response {
  if (error instanceof MissingKeyError) {
    return Response.json(
      {
        error: 'saknar_nyckel',
        message:
          'ANTHROPIC_API_KEY är inte satt. Lägg den i Vercels environment variables (eller .env.local) och deploya om. Tills dess får du mata in data för hand.',
      },
      { status: 503 },
    );
  }
  if (error instanceof Anthropic.RateLimitError) {
    return Response.json(
      { error: 'rate_limit', message: 'För många anrop mot Anthropic just nu. Försök igen strax.' },
      { status: 429 },
    );
  }
  if (error instanceof Anthropic.AuthenticationError) {
    return Response.json(
      { error: 'fel_nyckel', message: 'ANTHROPIC_API_KEY avvisades. Kontrollera nyckeln.' },
      { status: 401 },
    );
  }
  // Anthropics egen text, så att loggen visar vad som verkligen var fel.
  if (error instanceof Anthropic.APIError) console.error('[jarvis] Anthropic:', error.status, error.message);
  // Id:t pekar på en workspace som nyckeln inte når.
  if (error instanceof Anthropic.NotFoundError && /workspace/i.test(error.message)) {
    return Response.json(
      {
        error: 'fel_workspace',
        message:
          'ANTHROPIC_WORKSPACE_ID i Vercel hör inte ihop med nyckeln. Ta bort variabeln om nyckeln gäller en enda workspace, annars byt till rätt id. Deploya sedan om.',
      },
      { status: 503 },
    );
  }
  if (error instanceof Anthropic.APIError && /anthropic-workspace-id/.test(error.message)) {
    return Response.json(
      {
        error: 'saknar_workspace',
        message:
          'Nyckeln fungerar, men den gäller hela organisationen och måste då få veta vilken workspace den ska använda. ' +
          (process.env.ANTHROPIC_WORKSPACE_ID?.trim() && !workspaceUrMiljon()
            ? 'ANTHROPIC_WORKSPACE_ID i Vercel är inte ett giltigt id: det ska börja med wrkspc_. '
            : 'ANTHROPIC_WORKSPACE_ID saknas i Vercel. ') +
          'Enklast är att skapa en ny nyckel med Scope satt till en workspace. Deploya sedan om.',
      },
      { status: 503 },
    );
  }
  if (error instanceof Anthropic.APIError) {
    return Response.json(
      { error: 'api_fel', message: `Anthropic svarade ${error.status}: ${error.message}` },
      { status: 502 },
    );
  }
  const message = error instanceof Error ? error.message : 'Okänt fel';
  console.error('[jarvis] oväntat fel:', error);
  return Response.json({ error: 'oväntat', message }, { status: 500 });
}

/**
 * Webbsökningen. Förvalet är att modellen söker genom kod den skriver själv. Då följer inga källor
 * med svaret, och blir sökningarna för många avbryts allt utan resultat. Direkta anrop har alltid källor.
 */
export const webbsokning = (hogst: number): Anthropic.WebSearchTool20260209 => ({
  type: 'web_search_20260209',
  name: 'web_search',
  max_uses: Math.max(hogst, 1),
  allowed_callers: ['direct'],
});
