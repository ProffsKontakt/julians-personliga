import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import { connection } from 'next/server';
import Flikrad from '@/components/Flikrad';
import Algoritmvakt from '@/components/Algoritmvakt';
import Infallning from '@/components/Infallning';
import { JarvisProvider } from '@/components/jarvis/Jarvis';
import Rymd from '@/components/Rymd';
import Tryckljus from '@/components/Tryckljus';
import { AKTIVT_BOLAG } from '@/lib/forstaBolag';
import { forstaData } from '@/lib/forstaData';
import { RORELSE, tolkaRorelse } from '@/lib/rorelse';
import { StoreProvider } from '@/lib/store';
import { ANVANDARHUVUD } from '@/lib/supabase/proxy';
import './globals.css';

export const metadata: Metadata = {
  title: 'Jarvis',
  description: 'Personlig hubb — kvitton, kapital och kraft på ett ställe.',
  appleWebApp: {
    capable: true,
    title: 'Jarvis',
    statusBarStyle: 'black-translucent',
  },
  /*
   * Next skriver bara den nya taggen utan apple-prefix. Utan den gamla struntar
   * iPhone i statusBarStyle och lägger ett svart band överst i appen.
   */
  other: { 'apple-mobile-web-app-capable': 'yes' },
  manifest: '/manifest.webmanifest',
  /*
   * Utan deklarerade ikoner gissar webbläsaren på /favicon.ico och får 404.
   * SVG för skarpa flikar på skrivbordet, PNG för iOS — apple-touch-icon
   * stödjer inte SVG, så utan PNG:en blir hemskärmsikonen en tom ruta.
   */
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/apple-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  themeColor: '#07090c',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Sidorna måste renderas per förfrågan: skriptens engångskod i CSP:n (lib/csp.ts)
  // kan inte bakas in i en förbyggd sida.
  await connection();
  const anvandare = (await headers()).get(ANVANDARHUVUD);
  const forsta = anvandare ? await forstaData(anvandare) : null;
  const kakor = await cookies();
  const bolag = kakor.get(AKTIVT_BOLAG)?.value ?? null;
  return (
    // Konsta omdefinierar dark-varianten till `&:where(.dark, .dark *)`.
    // Utan klassen här hamnar hela appen i ljust läge oavsett systemtema.
    <html lang="sv" className="dark" data-rorelse={tolkaRorelse(kakor.get(RORELSE)?.value)}>
      <body>
        {/* Ambienten renderas av <Shell> (och av inloggningssidan), inte här:
            den måste ligga inuti det data-tron-satta trädet för att kunna
            ärva skärmens accentfärg. */}
        <StoreProvider forsta={forsta} forstaBolag={bolag}>
          <JarvisProvider>{children}</JarvisProvider>
          <Algoritmvakt />
        </StoreProvider>
        {/* Utanför sidorna: raden ska leva kvar mellan dem, annars har linsen
            ingenstans att glida ifrån. */}
        <Rymd />
        <Flikrad />
        <Tryckljus />
        <Infallning />
      </body>
    </html>
  );
}
