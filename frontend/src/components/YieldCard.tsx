"use client";

import { useAccount } from "wagmi";
import { useBalance } from "@/lib/hooks";
import { ASSET_IDS, ASSETS, fmtAsset } from "@/lib/assets";

/**
 * Idle balances are the float. Blend's pitch is turning exactly that into a
 * non-custodial yield product, routed to Morpho / Aave / Compound / Spark /
 * Pendle.
 *
 * Nothing here is live: no Blend integration exists yet and Blend publishes no
 * rate, so the figure below is an illustration driven by NEXT_PUBLIC_BLEND_APY
 * and is labelled as such. Do not present it as earned interest.
 */
const APY = Number(process.env.NEXT_PUBLIC_BLEND_APY ?? 4.2);

const VENUES = ["Morpho", "Aave", "Compound", "Spark", "Pendle"];

export function YieldCard() {
  const { address } = useAccount();
  const { data: info } = useBalance(address);

  // Every idle balance is float, whichever token it is held in.
  const rows = ASSET_IDS.map((id) => {
    const balance = BigInt(info?.balances?.[id]?.balance ?? "0");
    // Simple annualisation of the current idle balance — not accrued interest.
    return { id, balance, projectedYear: (balance * BigInt(Math.round(APY * 100))) / 10_000n };
  }).filter((r) => r.balance > 0n);

  return (
    <section className="card animate-risein overflow-hidden">
      <div className="flex items-center gap-2 border-b border-edge px-6 py-3.5">
        <span className="text-[14.5px] font-semibold">Earn on idle balance</span>
        <span className="rounded-md border border-warn/30 bg-warn/[0.08] px-1.5 py-0.5 text-[11.5px] font-semibold uppercase tracking-wider text-warn">
          Not live
        </span>
        <a
          href="https://blend.money/"
          target="_blank"
          rel="noreferrer"
          className="ml-auto text-[13.5px] text-muted transition hover:text-accent"
        >
          Blend ↗
        </a>
      </div>

      <div className="p-6">
        {rows.length === 0 ? (
          <p className="text-[14.5px] text-muted">
            Nothing idle yet — top up and this is what the float would earn.
          </p>
        ) : (
          rows.map((r) => (
            <div key={r.id} className="flex items-end justify-between gap-4 [&+&]:mt-4">
              <div>
                <p className="label">Idle {ASSETS[r.id].symbol}</p>
                <p className="mt-2 text-[31px] font-semibold leading-none tracking-tight">
                  {fmtAsset(r.id, r.balance)}{" "}
                  <span className="text-[16.5px] text-muted">{ASSETS[r.id].symbol}</span>
                </p>
              </div>
              <div className="text-right">
                <p className="label">At {APY}% APY</p>
                <p className="mt-2 text-[31px] font-semibold leading-none tracking-tight text-ok">
                  +{fmtAsset(r.id, r.projectedYear)}{" "}
                  <span className="text-[16.5px] text-muted">/yr</span>
                </p>
              </div>
            </div>
          ))
        )}

        <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-[#0e0e10]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-accent to-ok opacity-40"
            style={{ width: `${Math.min(APY * 12, 100)}%` }}
          />
        </div>

        <p className="mt-5 text-[14px] leading-relaxed text-muted">
          Your balance sits idle between rides. Blend turns idle user balances
          into a non-custodial yield product, routing to established lending
          venues — so the float earns while it waits for your next ticket.
        </p>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {VENUES.map((v) => (
            <span
              key={v}
              className="rounded-md border border-edge bg-[#0e0e10] px-2 py-1 text-[12.5px] text-[#a9a9b4]"
            >
              {v}
            </span>
          ))}
        </div>

        <p className="mt-4 text-[12.5px] leading-relaxed text-muted">
          Illustration only. Blend is not connected yet and publishes no rate —
          the {APY}% above is a placeholder, not an offer or a return you are
          earning.
        </p>
      </div>
    </section>
  );
}
