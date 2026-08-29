import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { ledger } from "@/lib/ledger";
import { priceWei } from "@/lib/payments";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address") ?? "";
  if (!isAddress(address))
    return NextResponse.json({ error: "bad_address" }, { status: 400 });

  const [balance, history] = await Promise.all([
    ledger.balanceOf(address),
    ledger.history(address, 12),
  ]);

  const price = priceWei();

  return NextResponse.json({
    balance: balance.toString(),
    pricePerRide: price.toString(),
    ridesLeft: price > 0n ? Number(balance / price) : 0,
    history,
  });
}
