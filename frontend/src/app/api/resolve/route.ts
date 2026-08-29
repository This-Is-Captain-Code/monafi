import { NextResponse } from "next/server";
import { backend, BackendError } from "@/lib/backend";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";
  if (!from || !to) {
    return NextResponse.json({ error: "from_and_to_required" }, { status: 400 });
  }
  try {
    return NextResponse.json(await backend.resolvePair(from, to));
  } catch (e) {
    const err = e as BackendError;
    return NextResponse.json(
      { error: err.message, detail: err.detail },
      { status: err.status ?? 502 }
    );
  }
}
