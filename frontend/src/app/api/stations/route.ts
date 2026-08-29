import { NextResponse } from "next/server";
import { backend, BackendError } from "@/lib/backend";

export const dynamic = "force-dynamic";

/**
 * Without `q`, the full station list (cached — it does not move).
 * With `q`, the agent's fuzzy resolver, which knows the aliases and quirks the
 * client-side filter cannot: "cp" -> Rajiv Chowk, "ndls" -> New Delhi,
 * "sector 15" -> Noida Sector-15.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q")?.trim();

  try {
    if (q) return NextResponse.json(await backend.resolveOne(q));

    const data = await backend.stations();
    return NextResponse.json(data, {
      headers: { "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400" },
    });
  } catch (e) {
    const err = e as BackendError;
    return NextResponse.json({ error: err.message }, { status: err.status ?? 502 });
  }
}
