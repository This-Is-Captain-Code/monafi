"use client";

import { useQuery } from "@tanstack/react-query";
import type { Job, Station } from "./types";
import { isTerminal } from "./phases";

/**
 * A crashed or timed-out serverless function returns no body at all, and
 * `res.json()` then throws "Unexpected end of JSON input" — which tells the
 * rider nothing about what actually happened. Read the text first and report
 * the status.
 */
export async function readJson(res: Response) {
  const text = await res.text();
  if (!text) {
    throw new Error(
      res.ok
        ? `The server returned an empty response (${res.status}).`
        : `The server failed with status ${res.status} and no message.`
    );
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Unexpected response from the server (${res.status}).`);
  }
}

const json = async (url: string) => {
  const r = await fetch(url);
  const data = await readJson(r);
  if (!r.ok) throw new Error(data.error ?? r.statusText);
  return data;
};

export type AppConfig = {
  chainId: number;
  treasury: string | null;
  prices: Record<string, string>;
  sharedStore: boolean;
  backend: {
    reachable: boolean;
    health: { status?: string; busy?: { id: string } | null } | null;
    login: { logged_in?: boolean } | null;
  };
};

export const useConfig = () =>
  useQuery<AppConfig>({
    queryKey: ["config"],
    queryFn: () => json("/api/config"),
    refetchInterval: 30_000,
  });

export const useStations = () =>
  useQuery<Station[]>({
    queryKey: ["stations"],
    queryFn: async () => (await json("/api/stations")).stations as Station[],
    staleTime: Infinity,
  });

/** Polls a booking job until it reaches a terminal state. */
export const useJob = (jobId?: string) =>
  useQuery<{ job: Job }>({
    queryKey: ["job", jobId],
    queryFn: () => json(`/api/ride/${jobId}`),
    enabled: Boolean(jobId),
    refetchInterval: (q) => (isTerminal(q.state.data?.job?.status) ? false : 1500),
  });

/**
 * Ask the agent's resolver what a piece of free text means. Used only when the
 * local filter comes up empty — that is where the aliases live ("cp", "ndls",
 * "huda city centre") and where typos and reordered words get repaired.
 */
export const useResolve = (q: string, enabled: boolean) =>
  useQuery<{ query: string; resolved: import("./types").Resolved }>({
    queryKey: ["resolve", q],
    queryFn: () => json(`/api/stations?q=${encodeURIComponent(q)}`),
    enabled: enabled && q.trim().length >= 2,
    staleTime: 5 * 60_000,
    retry: false,
  });

export type LedgerEntry = {
  id: string;
  at: number;
  asset: import("./assets").AssetId;
  amount: string;
  kind: "topup" | "hold" | "release";
  txHash?: string;
  jobId?: string;
  note?: string;
};

export type AssetBalance = {
  balance: string;
  pricePerRide: string;
  ridesLeft: number;
  decimals: number;
  symbol: string;
  address: string | null;
};

export type BalanceInfo = {
  balances: Record<import("./assets").AssetId, AssetBalance>;
  history: LedgerEntry[];
};

export const useBalance = (address?: string) =>
  useQuery<BalanceInfo>({
    queryKey: ["balance", address],
    queryFn: () => json(`/api/balance?address=${address}`),
    enabled: Boolean(address),
    refetchInterval: 10_000,
  });
