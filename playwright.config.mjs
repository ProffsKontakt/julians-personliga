import { defineConfig } from '@playwright/test';

/*
 * Kör mot produktionsbygget och en låtsasdatabas. Den riktiga databasen rörs
 * aldrig: adressen bakas in i bygget här, och .env.local läses inte över en
 * variabel som redan är satt. Bygget hamnar i .next, så kör `npm run build`
 * igen innan du startar appen lokalt mot riktig data.
 */
const APP = 3999;
const DB = 54999;
/*
 * GitHubs maskin saknar grafikkort, så rymden bakom sidorna ritas av processorn, för två
 * webbläsare samtidigt. Sidorna blir rätt men långsamma, och då räcker inte de vanliga gränserna.
 */
const LANGSAM = Boolean(process.env.CI);

export default defineConfig({
  testDir: './test/e2e',
  fullyParallel: true,
  timeout: LANGSAM ? 60_000 : 20_000,
  expect: { timeout: LANGSAM ? 15_000 : 5_000 },
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${APP}`,
    viewport: { width: 393, height: 852 },
    locale: 'sv-SE',
    actionTimeout: LANGSAM ? 15_000 : 5_000,
  },
  webServer: [
    {
      command: 'node test/e2e/databas.mjs',
      url: `http://localhost:${DB}/`,
      env: { STUB_PORT: String(DB) },
    },
    {
      command: `npx next build && npx next start -p ${APP}`,
      url: `http://localhost:${APP}/login`,
      timeout: 180_000,
      env: {
        NEXT_PUBLIC_SUPABASE_URL: `http://localhost:${DB}`,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'stub',
        HUBB_URL: `http://localhost:${DB}/hubb`,
        HUBB_NYCKEL: 'hubbnyckel',
        AVANZA_URL: `http://localhost:${DB}/avanza`,
        VISION_URL: `http://localhost:${DB}/vision`,
        RIKSBANK_URL: `http://localhost:${DB}/riksbank`,
        TIINGO_URL: `http://localhost:${DB}/tiingo`,
        TIINGO_API_KEY: 'tiingonyckel',
        // Låtsasdatabasens id för simulering@example.com.
        TIINGO_ANVANDARE: 'b77e447a-f15c-435c-8cdf-f64a30db18f5',
        ECB_URL: `http://localhost:${DB}/ecb`,
        ANTHROPIC_BASE_URL: `http://localhost:${DB}/anthropic`,
        ANTHROPIC_API_KEY: 'stub',
      },
    },
  ],
});
