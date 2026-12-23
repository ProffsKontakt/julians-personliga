import type { NextConfig } from 'next';

/** Gäller varje svar. CSP sätts i proxyn, eftersom den bär en engångskod. */
const SAKERHET = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
  },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  /*
   * Sidorna innehåller ingen data, bara skal, så de får ligga kvar i minnet.
   * Annars väntar varje flikbyte på ett svar från servern.
   */
  experimental: { staleTimes: { dynamic: 14_400, static: 14_400 } },
  poweredByHeader: false,
  // Konsta ships untranspiled-ish ESM; Next handles it, but this keeps
  // tree-shaking predictable across the react entry point.
  transpilePackages: ['konsta'],
  headers: async () => [{ source: '/:path*', headers: SAKERHET }],
};

export default nextConfig;
