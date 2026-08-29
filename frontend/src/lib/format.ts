import { formatEther } from "viem";

export const fmtMon = (wei: bigint, dp = 4) => {
  const n = Number(formatEther(wei));
  if (n === 0) return "0";
  if (n < 10 ** -dp) return `<${10 ** -dp}`;
  return n.toFixed(dp).replace(/\.?0+$/, "");
};

export const shortAddr = (a?: string) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");

export const shortHash = (h?: string) => (h ? `${h.slice(0, 10)}…${h.slice(-6)}` : "");
