import { NextResponse } from "next/server";
import { backend, BackendError } from "@/lib/backend";
import { ledger } from "@/lib/ledger";
import type { Job } from "@/lib/types";

export const dynamic = "force-dynamic";

/** A booking that produced no ticket must not stay charged. */
async function reconcile(job: Job) {
  if (job.status !== "failed" && job.status !== "dry_run_ok") return;
  await ledger.release(job.id, job.error ?? job.status);
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const includeQr = new URL(req.url).searchParams.get("include_qr") === "true";

  try {
    const job = (await backend.job(jobId, includeQr)) as unknown as Job;
    await reconcile(job);

    const held = await ledger.heldFor(jobId);
    const balance = held ? await ledger.balanceOf(held.address, held.asset) : null;

    return NextResponse.json({
      job,
      asset: held?.asset ?? null,
      charged: held ? (-BigInt(held.amount)).toString() : null,
      balance: balance?.toString() ?? null,
    });
  } catch (e) {
    const err = e as BackendError;
    return NextResponse.json(
      { error: err.message, detail: err.detail },
      { status: err.status ?? 502 }
    );
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  try {
    const res = await backend.cancel(jobId);
    await ledger.release(jobId, "cancelled");
    return NextResponse.json(res);
  } catch (e) {
    const err = e as BackendError;
    return NextResponse.json(
      { error: err.message, detail: err.detail },
      { status: err.status ?? 502 }
    );
  }
}
