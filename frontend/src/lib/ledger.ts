import "server-only";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { AssetId } from "./assets";

/**
 * Rider balances.
 *
 * An append-only ledger: every credit and debit is a row, and a balance is the
 * sum of the rows for an address. Nothing is ever mutated in place, so a
 * balance can always be explained by the entries that produced it.
 *
 * This is money, so it is written to disk rather than kept in memory — a
 * restart must not hand everyone a zero balance, or forget what they spent.
 */

export type Entry = {
  id: string;
  at: number;
  address: string; // lowercase
  /** Which token this row is denominated in. Balances never mix assets. */
  asset: AssetId;
  /** Positive credits the rider, negative debits them. Base units, as a
   *  string — wei for MON, 6-decimal units for USDC. */
  amount: string;
  kind: "topup" | "hold" | "release";
  /** Set on topups — the onchain payment, and the replay guard. */
  txHash?: string;
  /** Set on holds and releases — the booking they belong to. */
  jobId?: string;
  note?: string;
};

const FILE =
  process.env.LEDGER_FILE ?? join(process.cwd(), ".data", "ledger.json");

type State = { entries: Entry[] };

let cache: State | null = null;

/** All writes go through one chain so concurrent bookings cannot interleave a
 *  read-modify-write and lose an entry. */
let queue: Promise<unknown> = Promise.resolve();

const serialize = <T>(fn: () => Promise<T>): Promise<T> => {
  const next = queue.then(fn, fn);
  queue = next.catch(() => {});
  return next;
};

async function load(): Promise<State> {
  if (cache) return cache;
  try {
    const state = JSON.parse(await readFile(FILE, "utf8")) as State;
    // Rows written before USDC support have no asset; they were all MON.
    for (const e of state.entries) if (!e.asset) e.asset = "MON";
    cache = state;
  } catch {
    cache = { entries: [] };
  }
  return cache;
}

async function persist(state: State) {
  await mkdir(dirname(FILE), { recursive: true });
  // Write beside the real file and rename, so a crash mid-write cannot leave a
  // half-written ledger behind.
  const tmp = `${FILE}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(state, null, 2), "utf8");
  await rename(tmp, FILE);
}

const sum = (entries: Entry[], address: string, asset: AssetId) =>
  entries
    .filter((e) => e.address === address.toLowerCase() && e.asset === asset)
    .reduce((acc, e) => acc + BigInt(e.amount), 0n);

let counter = 0;
const newId = () => `${Date.now().toString(36)}-${(counter++).toString(36)}`;

async function append(entry: Omit<Entry, "id" | "at">) {
  const state = await load();
  const row: Entry = {
    ...entry,
    address: entry.address.toLowerCase(),
    id: newId(),
    at: Date.now(),
  };
  state.entries.push(row);
  await persist(state);
  return row;
}

export const ledger = {
  /** Spendable balance of one asset, in that asset's base units. */
  balanceOf: (address: string, asset: AssetId) =>
    serialize(async () => sum((await load()).entries, address, asset)),

  history: (address: string, limit = 20) =>
    serialize(async () =>
      (await load()).entries
        .filter((e) => e.address === address.toLowerCase())
        .slice(-limit)
        .reverse()
    ),

  /** Has this payment already been credited? Keeps a topup single-use. */
  txCredited: (txHash: string) =>
    serialize(async () =>
      (await load()).entries.some(
        (e) => e.kind === "topup" && e.txHash?.toLowerCase() === txHash.toLowerCase()
      )
    ),

  credit: (address: string, asset: AssetId, amount: bigint, txHash: string) =>
    serialize(async () => {
      const state = await load();
      // Re-check inside the lock: two requests carrying the same hash must not
      // both pass the check and both credit.
      if (
        state.entries.some(
          (e) => e.kind === "topup" && e.txHash?.toLowerCase() === txHash.toLowerCase()
        )
      ) {
        return null;
      }
      return append({
        address,
        asset,
        amount: amount.toString(),
        kind: "topup",
        txHash,
      });
    }),

  /** Debit for a booking. Returns null if the balance will not cover it. */
  hold: (
    address: string,
    asset: AssetId,
    amount: bigint,
    jobId: string,
    note?: string
  ) =>
    serialize(async () => {
      const state = await load();
      if (sum(state.entries, address, asset) < amount) return null;
      return append({
        address,
        asset,
        amount: (-amount).toString(),
        kind: "hold",
        jobId,
        note,
      });
    }),

  /** Give a debit back when the booking never produced a ticket. */
  release: (jobId: string, note: string) =>
    serialize(async () => {
      const state = await load();
      const held = state.entries.find((e) => e.kind === "hold" && e.jobId === jobId);
      if (!held) return null;
      if (state.entries.some((e) => e.kind === "release" && e.jobId === jobId)) {
        return null; // already refunded
      }
      return append({
        address: held.address,
        asset: held.asset,
        amount: (-BigInt(held.amount)).toString(),
        kind: "release",
        jobId,
        note,
      });
    }),

  heldFor: (jobId: string) =>
    serialize(async () =>
      (await load()).entries.find((e) => e.kind === "hold" && e.jobId === jobId) ?? null
    ),
};
