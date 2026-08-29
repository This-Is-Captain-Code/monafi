import { formatUnits, parseUnits } from "viem";

/**
 * What a rider can pay with. MON is native; USDC is an ERC-20, so the two take
 * different paths both when transferring and when verifying — but they share a
 * ledger, priced independently. No FX conversion happens anywhere: a USDC
 * balance buys rides at the USDC price, a MON balance at the MON price.
 */

export type AssetId = "MON" | "USDC";

export type Asset = {
  id: AssetId;
  symbol: string;
  decimals: number;
  /** Undefined for the native token. */
  address?: `0x${string}`;
  /** Price of one ride, in whole units. */
  pricePerRide: string;
};

/** Circle's native USDC on Monad mainnet (chain 143), verified onchain:
 *  symbol USDC, 6 decimals. Testnet uses a different deployment. */
const USDC_MAINNET = "0x754704Bc059F8C67012fEd69BC8A327a5aafb603";
const USDC_TESTNET = "0x534b2f3A21130d7a60830c2Df862319e593943A3";

const chainId = Number(process.env.NEXT_PUBLIC_MONAD_CHAIN_ID ?? 143);

const usdcAddress = (process.env.NEXT_PUBLIC_USDC_ADDRESS ??
  (chainId === 143 ? USDC_MAINNET : USDC_TESTNET)) as `0x${string}`;

export const ASSETS: Record<AssetId, Asset> = {
  MON: {
    id: "MON",
    symbol: "MON",
    decimals: 18,
    pricePerRide: process.env.NEXT_PUBLIC_RIDE_PRICE_MON ?? "0.5",
  },
  USDC: {
    id: "USDC",
    symbol: "USDC",
    decimals: 6,
    address: usdcAddress,
    pricePerRide: process.env.NEXT_PUBLIC_RIDE_PRICE_USDC ?? "0.30",
  },
};

export const ASSET_IDS: AssetId[] = ["MON", "USDC"];

export const isAssetId = (v: unknown): v is AssetId =>
  typeof v === "string" && v in ASSETS;

export const assetOf = (id: AssetId) => ASSETS[id];

export const toUnits = (id: AssetId, amount: string) =>
  parseUnits(amount, ASSETS[id].decimals);

export const priceOf = (id: AssetId) => toUnits(id, ASSETS[id].pricePerRide);

/** Display helper — trims trailing zeros without lying about small amounts. */
export const fmtAsset = (id: AssetId, amount: bigint, dp?: number) => {
  const places = dp ?? (id === "USDC" ? 2 : 4);
  const n = Number(formatUnits(amount, ASSETS[id].decimals));
  if (n === 0) return "0";
  if (n < 10 ** -places) return `<${10 ** -places}`;
  return n.toFixed(places).replace(/\.?0+$/, "");
};
