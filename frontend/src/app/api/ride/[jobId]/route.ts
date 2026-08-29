import { NextResponse } from "next/server";
import { backend, BackendError } from "@/lib/backend";
import type { Job } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const includeQr = new URL(req.url).searchParams.get("include_qr") === "true";

  try {
    const job = (await backend.job(jobId, includeQr)) as unknown as Job;
    return NextResponse.json({ job });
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
    return NextResponse.json(await backend.cancel(jobId));
  } catch (e) {
    const err = e as BackendError;
    return NextResponse.json(
      { error: err.message, detail: err.detail },
      { status: err.status ?? 502 }
    );
  }
}
