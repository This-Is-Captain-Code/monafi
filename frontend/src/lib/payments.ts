import "server-only";
import {
  createPublicClient,
  decodeEventLog,
  erc20Abi,
  http,
  type Address,
  type Hash,
} from "viem";
import { assetOf, type AssetId } from "./assets";
import { monad, MONAD_RPC_URL, TREASURY, hasTreasury } from "./chain";

/**
 * A booking is unlocked by one thing: a confirmed MON transfer from the rider
 * to our treasury. This verifies that transfer and makes sure a given payment
 * can only buy one ticket.
 */

export const publicClient = createPublicClient({
  chain: monad,
  transport: http(MONAD_RPC_URL),
});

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

/**
 * Confirms a top-up: a settled transfer of MON into the treasury wallet that
 * the connected rider is responsible for. The amount is whatever they sent —
 * it becomes their spendable balance.
 */
/**
 * ERC-20 top-ups are read from the receipt's Transfer logs rather than a trace:
 * the log's `from` topic is the token holder that actually moved the balance,
 * which is the connected account even when a smart wallet or relayer signed
 * the transaction.
 */
function collectErc20(
  receipt: { logs: readonly { address: string; topics: readonly string[]; data: string }[] },
  token: string,
  treasury: string
) {
  let total = 0n;
  const senders = new Set<string>();

  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== token) continue;
    let ev;
    try {
      ev = decodeEventLog({
        abi: erc20Abi,
        data: log.data as `0x${string}`,
        topics: log.topics as [signature: `0x${string}`, ...args: `0x${string}`[]],
      });
    } catch {
      continue; // not a Transfer/Approval we understand
    }
    if (ev.eventName !== "Transfer") continue;
    const { from, to, value } = ev.args as { from: string; to: string; value: bigint };
    if (to.toLowerCase() !== treasury) continue;
    total += value;
    senders.add(from.toLowerCase());
  }

  return { total, senders };
}

export async function verifyPayment(
  hash: Hash,
  payer: Address,
  asset: AssetId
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
  const meta = assetOf(asset);

  let total: bigint;
  let senders: Set<string>;

  if (meta.address) {
    ({ total, senders } = collectErc20(receipt, meta.address.toLowerCase(), treasury));
  } else {
    const frame = await trace(hash);
    ({ total, senders } = frame
      ? collect(frame, treasury)
      : collect(
          { from: tx.from, to: tx.to ?? undefined, value: "0x" + tx.value.toString(16) },
          treasury
        ));
  }

  if (total === 0n)
    return {
      ok: false,
      reason: "payment_to_wrong_address",
      info: {
        asset,
        sentTo: tx.to ?? "contract creation",
        treasury: TREASURY,
      },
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


  return { ok: true, value: total };
}
