import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { csp } from '../csp';
import { behoverKod } from '../tvafaktor';
import type { Database } from './types';

/** Sätts på vägen in till sidan när användaren är inloggad, med tvåfaktor om det krävs. */
export const ANVANDARHUVUD = 'x-jarvis-anvandare';

/** Sidor som får besökas utan session. Allt annat kräver inloggning. */
const OPEN_PATHS = ['/login', '/auth'];

export async function updateSession(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const policy = csp(
    nonce,
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NODE_ENV === 'development',
  );
  /** Next läser engångskoden ur förfrågans CSP och sätter den på sina skript. */
  const vidare = (anvandare?: string) => {
    const headers = new Headers(request.headers);
    // Aldrig från klienten: huvudet betyder att proxyn prövat sessionen.
    headers.delete(ANVANDARHUVUD);
    if (anvandare) headers.set(ANVANDARHUVUD, anvandare);
    headers.set('Content-Security-Policy', policy);
    const svar = NextResponse.next({ request: { headers } });
    svar.headers.set('Content-Security-Policy', policy);
    return svar;
  };
  let response = vidare();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  // Saknas konfigurationen går vi vidare orörda. Att låsa ute användaren
  // för att en miljövariabel fattas gör felsökningen onödigt svår.
  if (!url || !key) return response;

  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = vidare();
        for (const { name, value, options } of list) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // getUser(), inte getSession(): den förra verifierar token mot Supabase.
  // getSession() läser bara kakan, som klienten kan ha hittat på.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const kodSaknas =
    !!user?.factors?.length &&
    behoverKod(user.factors, (await supabase.auth.getSession()).data.session?.access_token);

  /** En förnyad session får inte tappas bort bara för att svaret omdirigerar. */
  const omdirigera = (mal: URL) => {
    const svar = NextResponse.redirect(mal);
    for (const kaka of response.cookies.getAll()) svar.cookies.set(kaka);
    return svar;
  };

  const path = request.nextUrl.pathname;
  const isOpen = OPEN_PATHS.some((p) => path === p || path.startsWith(p + '/'));

  /*
   * API-rutter får 401 med JSON, inte en omdirigering till inloggningssidan.
   * En POST som 302:as följs vidare som GET och klienten får en HTML-sida
   * tillbaka där den väntar sig JSON — ett fel som är svårt att förstå.
   *
   * Det här är också det enda som skyddar /api/receipt/parse och
   * /api/kapital/brief, som båda kostar pengar per anrop.
   */
  if ((!user || kodSaknas) && path.startsWith('/api/') && path !== '/api/vaken') {
    return NextResponse.json(
      { error: 'ej_inloggad', message: 'Du måste vara inloggad för att använda den här rutten.' },
      { status: 401 },
    );
  }

  if ((!user || kodSaknas) && !isOpen && path !== '/api/vaken') {
    const login = request.nextUrl.clone();
    login.pathname = '/login';
    login.search = '';
    if (kodSaknas) login.searchParams.set('steg', 'kod');
    // Spara vart användaren var på väg, så hen landar rätt efter inloggning.
    login.searchParams.set('next', path);
    return omdirigera(login);
  }

  if (user && !kodSaknas && path === '/login') {
    const home = request.nextUrl.clone();
    home.pathname = '/';
    home.search = '';
    return omdirigera(home);
  }

  // Bara när en hel sida öppnas. Förhämtningen av flikarna ska inte läsa om allt.
  if (user && !kodSaknas && !isOpen && request.headers.get('sec-fetch-dest') === 'document') {
    const svar = vidare(user.id);
    for (const kaka of response.cookies.getAll()) svar.cookies.set(kaka);
    return svar;
  }
  return response;
}
