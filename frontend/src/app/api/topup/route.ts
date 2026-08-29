import { NextResponse } from "next/server";
import { isAddress, isHash, type Address, type Hash } from "viem";
import { verifyPayment } from "@/lib/payments";
import { ledger } from "@/lib/ledger";
import { isAssetId } from "@/lib/assets";

export const dynamic = "force-dynamic";

/**
 * Credit a rider's balance from a confirmed transfer into the treasury wallet.
 * MON arrives as a native transfer, USDC as an ERC-20 Transfer — the verifier
 * handles both. The tokens sit in that wallet as escrow; this ledger says whose
 * they are.
 */
export async function POST(req: Request) {
  const { address, txHash, asset } = (await req.json().catch(() => ({}))) as {
    address?: string;
    txHash?: string;
    asset?: string;
  };

  if (!address || !isAddress(address))
    return NextResponse.json({ error: "bad_address" }, { status: 400 });
  if (!txHash || !isHash(txHash))
    return NextResponse.json({ error: "bad_tx_hash" }, { status: 400 });
  if (!isAssetId(asset))
    return NextResponse.json({ error: "unknown_asset" }, { status: 400 });

  if (await ledger.txCredited(txHash))
    return NextResponse.json({ error: "topup_already_credited" }, { status: 409 });

  // Any amount that actually reaches the treasury counts — there is no floor.
  const verdict = await verifyPayment(txHash as Hash, address as Address, asset);
  if (!verdict.ok) {
    console.error("[topup] rejected", asset, verdict.reason, verdict.info ?? {}, txHash);
    return NextResponse.json(
      { error: verdict.reason, info: verdict.info },
      { status: 402 }
    );
  }

  const row = await ledger.credit(address, asset, verdict.value, txHash);
  if (!row)
    return NextResponse.json({ error: "topup_already_credited" }, { status: 409 });

  return NextResponse.json({
    asset,
    credited: verdict.value.toString(),
    balance: (await ledger.balanceOf(address, asset)).toString(),
  });
}
