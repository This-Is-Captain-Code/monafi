import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { ledger } from "@/lib/ledger";
import { ASSETS, ASSET_IDS, priceOf } from "@/lib/assets";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address") ?? "";
  if (!isAddress(address))
    return NextResponse.json({ error: "bad_address" }, { status: 400 });

  const balances = Object.fromEntries(
    await Promise.all(
      ASSET_IDS.map(async (id) => {
        const balance = await ledger.balanceOf(address, id);
        const price = priceOf(id);
        return [
          id,
          {
            balance: balance.toString(),
            pricePerRide: price.toString(),
            ridesLeft: price > 0n ? Number(balance / price) : 0,
            decimals: ASSETS[id].decimals,
            symbol: ASSETS[id].symbol,
            address: ASSETS[id].address ?? null,
          },
        ];
      })
    )
  );

  return NextResponse.json({
    balances,
    history: await ledger.history(address, 12),
  });
}
