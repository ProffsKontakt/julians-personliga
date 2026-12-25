/** Papperen som alltid går att välja, utöver aktierna i marknadslistan. Id:n hos Avanza, handlade på Xetra i euro. */
export const FONDER: Record<string, string> = {
  '384747': 'iShares Core MSCI World',
  '1063851': 'iShares Core S&P 500',
  '1233192': 'Xtrackers NASDAQ 100',
  '1063708': 'Amundi Core STOXX Europe 600',
  '1063844': 'iShares Core MSCI EM IMI',
  '1064169': 'iShares MSCI World Small Cap',
  '1063691': 'Xtrackers MSCI World Momentum',
  '1063871': 'Xtrackers MSCI World Quality',
  '1063920': 'Xtrackers MSCI World Information Technology',
  '1233117': 'VanEck Semiconductor',
  '1064273': 'Xtrackers MSCI World Health Care',
  '1063559': 'Xtrackers MSCI World Energy',
  '1077331': 'Xetra-Gold',
  '384764': 'iShares $ Treasury Bond 7-10yr',
  '479446': 'Xtrackers II EUR Overnight Rate Swap',
};
/** Det kontot mäts mot. */
export const INDEX = '384747';
/** De största. Deras kurser visas aldrig för modellen, se lib/krypto/hamta.ts. */
export const KRYPTO = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB'] as const;
