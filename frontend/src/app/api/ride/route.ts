import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { backend, BackendError } from "@/lib/backend";
import { ledger } from "@/lib/ledger";
import { isAssetId, priceOf, type AssetId } from "@/lib/assets";

export const dynamic = "force-dynamic";

/**
 * Book against the rider's escrowed balance. No wallet signature here — they
 * paid once, at top-up.
 *
 * The debit is taken BEFORE the agent starts. Booking first and debiting after
 * looks safer but is not: if the debit then fails, a real ticket has already
 * been bought and there is nothing to charge it to. Taking the debit first
 * means the worst case is a rider briefly debited for a booking that never
 * started, which is released immediately.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      from?: string;
      to?: string;
      passengers?: number;
      address?: string;
      asset?: string;
    };

    const { from, to, address } = body;
    const passengers = Math.min(Math.max(Number(body.passengers ?? 1), 1), 6);
    const asset: AssetId = isAssetId(body.asset) ? body.asset : "MON";

    if (!from || !to)
      return NextResponse.json({ error: "from_and_to_required" }, { status: 400 });
    if (!address || !isAddress(address))
      return NextResponse.json({ error: "bad_address" }, { status: 400 });

    const cost = priceOf(asset) * BigInt(passengers);

    // Reserve the fare. This both checks and debits, atomically.
    const jobRef = `pending-${Date.now().toString(36)}-${Math.round(Number(cost % 100000n))}`;
    const held = await ledger.hold(address, asset, cost, jobRef, `${from} → ${to}`);
    if (!held) {
      const balance = await ledger.balanceOf(address, asset);
      return NextResponse.json(
        {
          error: "insufficient_balance",
          asset,
          need: cost.toString(),
          have: balance.toString(),
        },
        { status: 402 }
      );
    }

    let job: { job_id: string; status: string };
    try {
      job = await backend.book({ from, to, passengers, pay: "card" });
    } catch (e) {
      // Nothing was booked, so nothing should be owed.
      await ledger.release(jobRef, "booking_never_started");
      const err = e as BackendError;
      return NextResponse.json(
        { error: err.message, detail: err.detail },
        { status: err.status ?? 502 }
      );
    }

    // Re-key the debit onto the real job id so refunds can find it later.
    await ledger.rekeyHold(jobRef, job.job_id);

    return NextResponse.json(
      {
        jobId: job.job_id,
        status: job.status,
        asset,
        charged: cost.toString(),
        balance: (await ledger.balanceOf(address, asset)).toString(),
      },
      { status: 202 }
    );
  } catch (e) {
    // Never let this route end without a body — the client parses JSON, and an
    // empty response reads as a mystery failure even when the booking worked.
    console.error("[ride] unhandled", e);
    return NextResponse.json(
      { error: "server_error", detail: (e as Error).message?.slice(0, 200) },
      { status: 500 }
    );
  }
}
