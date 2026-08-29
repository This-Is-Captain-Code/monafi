import { NextResponse } from "next/server";
import { isAddress, isHash, type Address, type Hash } from "viem";
import { backend, BackendError } from "@/lib/backend";
import { claim, claimedBy, verifyPayment } from "@/lib/payments";

export const dynamic = "force-dynamic";

/** Pay first, then book. The payment tx is the receipt the agent works against. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    from?: string;
    to?: string;
    passengers?: number;
    address?: string;
    txHash?: string;
  };

  const { from, to, address, txHash } = body;
  const passengers = Math.min(Math.max(Number(body.passengers ?? 1), 1), 6);

  if (!from || !to)
    return NextResponse.json({ error: "from_and_to_required" }, { status: 400 });
  if (!address || !isAddress(address))
    return NextResponse.json({ error: "bad_address" }, { status: 400 });
  if (!txHash || !isHash(txHash))
    return NextResponse.json({ error: "bad_tx_hash" }, { status: 400 });

  const already = claimedBy(txHash);
  if (already)
    return NextResponse.json(
      { error: "payment_already_used", jobId: already },
      { status: 409 }
    );

  const verdict = await verifyPayment(txHash as Hash, address as Address, passengers);
  if (!verdict.ok) {
    console.error("[ride] payment rejected", verdict.reason, verdict.info ?? {}, txHash);
    return NextResponse.json(
      { error: verdict.reason, info: verdict.info },
      { status: 402 }
    );
  }

  try {
    const job = await backend.book({ from, to, passengers, pay: "card" });
    claim(txHash, job.job_id);
    return NextResponse.json(
      { jobId: job.job_id, status: job.status, txHash, paid: verdict.value.toString() },
      { status: 202 }
    );
  } catch (e) {
    const err = e as BackendError;
    return NextResponse.json(
      { error: err.message, detail: err.detail },
      { status: err.status ?? 502 }
    );
  }
}
