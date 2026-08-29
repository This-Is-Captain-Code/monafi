import "server-only";
import {
  createPublicClient,
  formatEther,
  http,
  parseEther,
  type Address,
  type Hash,
} from "viem";
import { monad, MONAD_RPC_URL, TREASURY, hasTreasury, PRICE_MON } from "./chain";

/**
 * A booking is unlocked by one thing: a confirmed MON transfer from the rider
 * to our treasury. This verifies that transfer and makes sure a given payment
 * can only buy one ticket.
 */

export const publicClient = createPublicClient({
  chain: monad,
  transport: http(MONAD_RPC_URL),
});

export const priceWei = () => parseEther(PRICE_MON);

/** Payments already spent on a booking, so the same hash can't be replayed. */
const used: Map<string, string> = (globalThis as any).__monafiUsedTx ??
  ((globalThis as any).__monafiUsedTx = new Map());

export const claimedBy = (hash: string) => used.get(hash.toLowerCase()) ?? null;
export const claim = (hash: string, jobId: string) => used.set(hash.toLowerCase(), jobId);

export type Verdict =
  | { ok: true; value: bigint }
  | { ok: false; reason: string; info?: Record<string, string> };

type CallFrame = {
  from?: string;
  to?: string;
  value?: string;
  calls?: CallFrame[];
};

/**
 * Sum everything that actually landed on the treasury in this transaction, and
 * note who sent each part.
 *
 * A plain EOA transfer is the top-level call and nothing else. A smart-contract
 * wallet pays the treasury from an inner call, where the sender is the smart
 * account — which is the address the rider is connected as. Reading only the
 * top-level `from` would reject every smart-account payment.
 */
function collect(frame: CallFrame, treasury: string) {
  let total = 0n;
  const senders = new Set<string>();

  const walk = (f: CallFrame) => {
    const value = f.value ? BigInt(f.value) : 0n;
    if (value > 0n && (f.to ?? "").toLowerCase() === treasury) {
      total += value;
      if (f.from) senders.add(f.from.toLowerCase());
    }
    for (const child of f.calls ?? []) walk(child);
  };

  walk(frame);
  return { total, senders };
}

async function trace(hash: Hash): Promise<CallFrame | null> {
  try {
    return (await publicClient.request({
      method: "debug_traceTransaction",
      params: [hash, { tracer: "callTracer" }],
    } as never)) as CallFrame;
  } catch {
    return null; // RPC without tracing — fall back to the top-level view.
  }
}

export async function verifyPayment(
  hash: Hash,
  payer: Address,
  passengers = 1
): Promise<Verdict> {
  if (!hasTreasury) return { ok: false, reason: "treasury_not_configured" };

  let receipt;
  try {
    receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 60_000 });
  } catch {
    return { ok: false, reason: "payment_not_confirmed" };
  }
  if (receipt.status !== "success") return { ok: false, reason: "payment_reverted" };

  const tx = await publicClient.getTransaction({ hash });
  const treasury = TREASURY.toLowerCase();
  const claimant = payer.toLowerCase();
  const required = priceWei() * BigInt(passengers);

  const frame = await trace(hash);
  const { total, senders } = frame
    ? collect(frame, treasury)
    : collect(
        { from: tx.from, to: tx.to ?? undefined, value: "0x" + tx.value.toString(16) },
        treasury
      );

  if (total === 0n)
    return {
      ok: false,
      reason: "payment_to_wrong_address",
      info: { sentTo: tx.to ?? "contract creation", treasury: TREASURY },
    };

  // The rider must be responsible for the money: either they signed the
  // transaction, or their account is what paid the treasury inside it.
  const theirs = tx.from.toLowerCase() === claimant || senders.has(claimant);
  if (!theirs)
    return {
      ok: false,
      reason: "payment_from_another_wallet",
      info: {
        signedBy: tx.from,
        paidTreasury: [...senders].join(", ") || "unknown",
        claimedBy: payer,
      },
    };

  if (total < required)
    return {
      ok: false,
      reason: "payment_too_small",
      info: { paid: formatEther(total), required: formatEther(required) },
    };

  return { ok: true, value: total };
}
