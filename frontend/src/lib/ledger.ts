import "server-only";
import type { AssetId } from "./assets";
import { store } from "./ledgerStore";

/**
 * Rider balances.
 *
 * An append-only ledger: every credit and debit is a row, and a balance is the
 * sum of the rows for one address and one asset. Nothing is mutated in place,
 * so a balance can always be explained by the entries that produced it.
 *
 * Where the rows live is `ledgerStore`'s problem — a file on a single server,
 * Redis when there is more than one instance.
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

let counter = 0;
const newId = () => `${Date.now().toString(36)}-${(counter++).toString(36)}`;

const row = (e: Omit<Entry, "id" | "at">): Entry => ({
  ...e,
  address: e.address.toLowerCase(),
  id: newId(),
  at: Date.now(),
});

const sumOf = (rows: Entry[], asset: AssetId) =>
  rows.reduce((acc, e) => (e.asset === asset ? acc + BigInt(e.amount) : acc), 0n);

export const ledger = {
  /** Spendable balance of one asset, in that asset's base units. */
  balanceOf: async (address: string, asset: AssetId) =>
    sumOf(await store.entries(address), asset),

  history: async (address: string, limit = 20) =>
    (await store.entries(address)).slice(-limit).reverse(),

  /** Has this payment already been credited? Keeps a topup single-use. */
  txCredited: (txHash: string) => store.hasTopup(txHash),

  credit: async (address: string, asset: AssetId, amount: bigint, txHash: string) => {
    // Claim the hash first: two requests carrying the same payment must not
    // both pass the check and both credit.
    if (!(await store.markTopup(txHash))) return null;

    return store.transact(address, (rows, push) => {
      if (
        rows.some(
          (e) => e.kind === "topup" && e.txHash?.toLowerCase() === txHash.toLowerCase()
        )
      ) {
        return null;
      }
      const entry = row({ address, asset, amount: amount.toString(), kind: "topup", txHash });
      push(entry);
      return entry;
    });
  },

  /** Debit for a booking. Returns null if the balance will not cover it. */
  hold: async (
    address: string,
    asset: AssetId,
    amount: bigint,
    jobId: string,
    note?: string
  ) => {
    const entry = await store.transact(address, (rows, push) => {
      if (sumOf(rows, asset) < amount) return null;
      const e = row({
        address,
        asset,
        amount: (-amount).toString(),
        kind: "hold",
        jobId,
        note,
      });
      push(e);
      return e;
    });
    if (entry) await store.linkJob(jobId, address);
    return entry;
  },

  /** Give a debit back when the booking never produced a ticket. */
  release: async (jobId: string, note: string) => {
    const held = await ledger.heldFor(jobId);
    if (!held) return null;

    return store.transact(held.address, (rows, push) => {
      if (!rows.some((e) => e.kind === "hold" && e.jobId === jobId)) return null;
      if (rows.some((e) => e.kind === "release" && e.jobId === jobId)) return null;
      const source = rows.find((e) => e.kind === "hold" && e.jobId === jobId)!;
      const entry = row({
        address: source.address,
        asset: source.asset,
        amount: (-BigInt(source.amount)).toString(),
        kind: "release",
        jobId,
        note,
      });
      push(entry);
      return entry;
    });
  },

  /** Move an existing hold onto the real job id once the agent has started. */
  rekeyHold: async (fromJobId: string, toJobId: string) => {
    const address = await store.jobAddress(fromJobId);
    if (!address) return null;
    const moved = await store.transact(address, (rows) => {
      const held = rows.find((e) => e.kind === "hold" && e.jobId === fromJobId);
      if (!held) return null;
      held.jobId = toJobId;
      return held;
    });
    if (moved) {
      await store.linkJob(toJobId, address);
      await store.rewrite(address);
    }
    return moved;
  },

  heldFor: async (jobId: string) => {
    const address = await store.jobAddress(jobId);
    if (!address) return null;
    const rows = await store.entries(address);
    return rows.find((e) => e.kind === "hold" && e.jobId === jobId) ?? null;
  },
};
