import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { backend, BackendError } from "@/lib/backend";
import { priceWei } from "@/lib/payments";
import { ledger } from "@/lib/ledger";

export const dynamic = "force-dynamic";

/**
 * Book against the rider's escrowed balance. No wallet signature here — they
 * paid once, at top-up. This debits the fare and starts the agent, and puts the
 * debit back if the booking never gets off the ground.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    from?: string;
    to?: string;
    passengers?: number;
    address?: string;
  };

  const { from, to, address } = body;
  const passengers = Math.min(Math.max(Number(body.passengers ?? 1), 1), 6);

  if (!from || !to)
    return NextResponse.json({ error: "from_and_to_required" }, { status: 400 });
  if (!address || !isAddress(address))
    return NextResponse.json({ error: "bad_address" }, { status: 400 });

  const cost = priceWei() * BigInt(passengers);
  const balance = await ledger.balanceOf(address);
  if (balance < cost) {
    return NextResponse.json(
      {
        error: "insufficient_balance",
        need: cost.toString(),
        have: balance.toString(),
      },
      { status: 402 }
    );
  }

  // Start the agent first: the job id is what the debit is keyed on, and a
  // booking that never starts should never cost anything.
  let job: { job_id: string; status: string };
  try {
    job = await backend.book({ from, to, passengers, pay: "card" });
  } catch (e) {
    const err = e as BackendError;
    return NextResponse.json(
      { error: err.message, detail: err.detail },
      { status: err.status ?? 502 }
    );
  }

  const held = await ledger.hold(address, cost, job.job_id, `${from} → ${to}`);
  if (!held) {
    // Balance moved between the check and the debit. Do not let the ride run
    // for free — stop the agent and hand back the error.
    await backend.cancel(job.job_id).catch(() => {});
    return NextResponse.json({ error: "insufficient_balance" }, { status: 402 });
  }

  return NextResponse.json(
    {
      jobId: job.job_id,
      status: job.status,
      charged: cost.toString(),
      balance: (await ledger.balanceOf(address)).toString(),
    },
    { status: 202 }
  );
}
