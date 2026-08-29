import { NextResponse } from "next/server";
import { backend, BackendError } from "@/lib/backend";
import { MONAD_CHAIN_ID, TREASURY, hasTreasury, PRICE_MON } from "@/lib/chain";

export const dynamic = "force-dynamic";

export async function GET() {
  let health: unknown = null;
  let login: unknown = null;
  let reachable = true;

  try {
    [health, login] = await Promise.all([
      backend.health(),
      backend.loginStatus().catch(() => null),
    ]);
  } catch (e) {
    reachable = false;
    if (!(e instanceof BackendError)) throw e;
  }

  return NextResponse.json({
    chainId: MONAD_CHAIN_ID,
    treasury: hasTreasury ? TREASURY : null,
    priceMon: PRICE_MON,
    backend: { reachable, health, login },
  });
}
