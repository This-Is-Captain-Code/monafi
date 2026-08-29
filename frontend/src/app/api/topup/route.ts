import { NextResponse } from "next/server";
import { isAddress, isHash, parseEther, type Address, type Hash } from "viem";
import { verifyPayment } from "@/lib/payments";
import { ledger } from "@/lib/ledger";

export const dynamic = "force-dynamic";

/** Smallest top-up worth a browser round trip. */
const MIN_TOPUP = parseEther(process.env.MIN_TOPUP_MON ?? "0.01");

/**
 * Credit a rider's balance from a confirmed transfer into the treasury wallet.
 * The MON sits in that wallet as escrow; this ledger says whose it is.
 */
export async function POST(req: Request) {
  const { address, txHash } = (await req.json().catch(() => ({}))) as {
    address?: string;
    txHash?: string;
  };

  if (!address || !isAddress(address))
    return NextResponse.json({ error: "bad_address" }, { status: 400 });
  if (!txHash || !isHash(txHash))
    return NextResponse.json({ error: "bad_tx_hash" }, { status: 400 });

  if (await ledger.txCredited(txHash))
    return NextResponse.json({ error: "topup_already_credited" }, { status: 409 });

  const verdict = await verifyPayment(txHash as Hash, address as Address, MIN_TOPUP);
  if (!verdict.ok) {
    console.error("[topup] rejected", verdict.reason, verdict.info ?? {}, txHash);
    return NextResponse.json(
      { error: verdict.reason, info: verdict.info },
      { status: 402 }
    );
  }

  const row = await ledger.credit(address, verdict.value, txHash);
  if (!row)
    return NextResponse.json({ error: "topup_already_credited" }, { status: 409 });

  return NextResponse.json({
    credited: verdict.value.toString(),
    balance: (await ledger.balanceOf(address)).toString(),
  });
}
