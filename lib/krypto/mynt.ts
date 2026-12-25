/** Kryptovalutorna appen visar: de största som har kurser hos källan. Tickern är också id. */
export const MYNT: Record<string, string> = {
  BTC: 'Bitcoin', ETH: 'Ethereum', XRP: 'XRP', BNB: 'BNB', SOL: 'Solana', TRX: 'Tron', DOGE: 'Dogecoin', ADA: 'Cardano',
  HYPE: 'Hyperliquid', LINK: 'Chainlink', ZEC: 'Zcash', BCH: 'Bitcoin Cash', XLM: 'Stellar', SUI: 'Sui', AVAX: 'Avalanche',
  LTC: 'Litecoin', HBAR: 'Hedera', SHIB: 'Shiba Inu', UNI: 'Uniswap', DOT: 'Polkadot', AAVE: 'Aave', TAO: 'Bittensor',
  NEAR: 'Near', PEPE: 'Pepe', ICP: 'Internet Computer', ETC: 'Ethereum Classic', ONDO: 'Ondo', POL: 'Polygon',
  WLD: 'Worldcoin', ALGO: 'Algorand', ATOM: 'Cosmos', ENA: 'Ethena', FIL: 'Filecoin', ARB: 'Arbitrum', VET: 'VeChain',
  RENDER: 'Render', SEI: 'Sei', OP: 'Optimism', INJ: 'Injective', DASH: 'Dash',
};

export const arMynt = (id: unknown): id is string => typeof id === 'string' && Object.hasOwn(MYNT, id);

export const sokMynt = (q: string): { id: string; namn: string }[] => {
  const s = q.toLowerCase();
  return Object.entries(MYNT)
    .filter(([id, namn]) => id.toLowerCase().startsWith(s) || namn.toLowerCase().split(' ').some((o) => o.startsWith(s)))
    .slice(0, 5)
    .map(([id, namn]) => ({ id, namn }));
};

export interface Myntrad {
  id: string;
  namn: string;
  kurs: number;
  /** Dagen kursen gäller, i UTC. */
  dag: string;
  /** Omsatt senaste dygnet, i miljoner dollar. */
  omsatt: number;
  /** Procent. `null` när myntet inte handlades då. */
  d1: number | null;
  v1: number | null;
  m1: number | null;
  ar1: number | null;
}
