export const runtime = 'nodejs';

/**
 * Supabase pausar gratisprojekt efter en veckas stillhet. Vercel anropar den
 * här en gång om dygnet (vercel.json). Öppen utan inloggning med flit: den
 * läser ingenting, och svaret cachas så att upprepade anrop inte når databasen.
 */
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return Response.json({ vaken: false }, { status: 503 });
  const svar = await fetch(`${url}/rest/v1/rpc/vaken`, {
    headers: { apikey: key },
    next: { revalidate: 3600 },
  }).catch(() => null);
  const vaken = svar?.ok ?? false;
  if (!vaken) console.error('[jarvis] databasen svarade inte på pingen:', svar?.status);
  return Response.json({ vaken }, { status: vaken ? 200 : 502 });
}
