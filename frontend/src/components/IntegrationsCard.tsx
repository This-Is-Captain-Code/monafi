"use client";

import { brands } from "@/lib/brands";

/**
 * The metro ticket is one checkout page. These are the next ones — the same
 * primitive (an agent holding a payment credential against an onchain balance)
 * pointed at anything with a checkout.
 */
export function IntegrationsCard() {
  return (
    <section className="card animate-risein overflow-hidden">
      <div className="flex items-center gap-2 border-b border-edge px-6 py-3.5">
        <span className="text-[14.5px] font-semibold">Pay for anything, next</span>
        <span className="rounded-md border border-edge px-1.5 py-0.5 text-[11.5px] font-semibold uppercase tracking-wider text-muted">
          Roadmap
        </span>
      </div>

      <div className="grid grid-cols-2 gap-px bg-edge sm:grid-cols-3">
        {brands.map((b) => (
          <div
            key={b.slug}
            className="group flex flex-col items-center gap-2 bg-panel px-3 py-5 transition hover:bg-[#16161a]"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-7 w-7 opacity-70 transition group-hover:opacity-100"
              style={{ color: b.hex === "000000" ? "#e8e8ee" : `#${b.hex}` }}
              fill="currentColor"
              role="img"
              aria-label={b.title}
            >
              <path d={b.path} />
            </svg>
            <span className="text-[13.5px] font-medium text-[#c9c9d2]">{b.title}</span>
            <span className="text-[12px] text-muted">{b.blurb}</span>
          </div>
        ))}
      </div>

      <p className="border-t border-edge px-6 py-4 text-[13.5px] leading-relaxed text-muted">
        The metro ticket is one integration. The primitive is an agent holding a
        payment credential against your onchain balance — which works anywhere
        there is a checkout page. None of these are connected yet.
      </p>
    </section>
  );
}
