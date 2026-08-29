import { defineChain } from "viem";

export const MONAD_CHAIN_ID = Number(process.env.NEXT_PUBLIC_MONAD_CHAIN_ID ?? 143);

export const MONAD_RPC_URL =
  process.env.NEXT_PUBLIC_MONAD_RPC_URL ?? "https://rpc.monad.xyz";

const EXPLORER =
  process.env.NEXT_PUBLIC_MONAD_EXPLORER ?? "https://monadscan.com";

export const monad = defineChain({
  id: MONAD_CHAIN_ID,
  name: MONAD_CHAIN_ID === 143 ? "Monad" : "Monad Testnet",
  nativeCurrency: { name: "Monad", symbol: "MON", decimals: 18 },
  rpcUrls: { default: { http: [MONAD_RPC_URL] } },
  blockExplorers: { default: { name: "Monad Explorer", url: EXPLORER } },
  testnet: MONAD_CHAIN_ID !== 143,
});

/** Where riders send MON. The agent's card is funded out of this. */
export const TREASURY = (process.env.NEXT_PUBLIC_TREASURY_ADDRESS ?? "") as `0x${string}`;

export const hasTreasury = /^0x[0-9a-fA-F]{40}$/.test(TREASURY);

/** Flat price of one ride, in MON. Real money on mainnet — keep it honest. */
export const PRICE_MON = process.env.NEXT_PUBLIC_RIDE_PRICE_MON ?? "0.5";

export const txUrl = (hash: string) => `${EXPLORER}/tx/${hash}`;
