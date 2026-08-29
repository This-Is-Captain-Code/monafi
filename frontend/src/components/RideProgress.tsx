"use client";

import { useState } from "react";
import type { Job } from "@/lib/types";
import { phasesFor, type Phase } from "@/lib/phases";
import { txUrl } from "@/lib/chain";
import { shortHash } from "@/lib/format";
import { Check, Cross, Link, Spinner } from "./Icons";

function Bullet({ state }: { state: Phase["state"] }) {
  if (state === "done")
    return (
      <span className="grid h-6 w-6 place-items-center rounded-full bg-ok/15 text-ok">
        <Check className="h-3.5 w-3.5" />
      </span>
    );
  if (state === "active")
    return (
      <span className="grid h-6 w-6 place-items-center rounded-full bg-accent/15 text-accent">
        <Spinner className="h-3.5 w-3.5" />
      </span>
    );
  if (state === "failed")
    return (
      <span className="grid h-6 w-6 place-items-center rounded-full bg-bad/15 text-bad">
        <Cross className="h-3.5 w-3.5" />
      </span>
    );
  return (
    <span className="grid h-6 w-6 place-items-center rounded-full border border-edge">
      <span className="h-1.5 w-1.5 rounded-full bg-[#2e2e36]" />
    </span>
  );
}

export function RideProgress({
  job,
  txHash,
  onCancel,
}: {
  job: Job | null;
  txHash?: string;
  onCancel?: () => void;
}) {
  const [showLog, setShowLog] = useState(false);
  const phases = phasesFor(job, Boolean(txHash));
  const running = job ? !["done", "failed", "dry_run_ok"].includes(job.status) : true;

  return (
    <section className="card animate-risein p-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="label">Agent</p>
          <p className="mt-1.5 text-[15px] font-semibold">
            {job?.status === "done"
              ? "Booking complete"
              : job?.status === "failed"
                ? "Booking failed"
                : job?.status === "waiting_otp"
                  ? "Waiting on the bank"
                  : "Booking your ticket"}
          </p>
        </div>
        {running && onCancel && (
          <button className="btn-ghost px-3 py-2 text-[12px] hover:text-bad" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>

      <ol className="mt-6">
        {phases.map((p, i) => (
          <li key={p.key} className="flex gap-3.5">
            <div className="flex flex-col items-center">
              <Bullet state={p.state} />
              {i < phases.length - 1 && (
                <span className={`w-px flex-1 ${p.state === "done" ? "bg-ok/25" : "bg-edge"}`} />
              )}
            </div>
            <div className={`min-w-0 flex-1 pb-4 ${p.state === "pending" ? "opacity-40" : ""}`}>
              <p className="text-[14px] font-medium leading-6">{p.title}</p>
              <p className="truncate text-[12px] leading-5 text-muted">{p.detail ?? p.hint}</p>
            </div>
          </li>
        ))}
      </ol>

      {txHash && (
        <a
          href={txUrl(txHash)}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-2 rounded-lg border border-edge bg-[#0e0e10] px-3 py-2
                     text-[12px] transition hover:border-accent/40"
        >
          <span className="text-muted">Payment</span>
          <span className="ml-auto font-mono text-[#c9c9d2]">{shortHash(txHash)}</span>
          <Link className="h-3 w-3 text-muted" />
        </a>
      )}

      {job?.status === "failed" && job.error && (
        <p className="mt-3 rounded-lg border border-bad/25 bg-bad/[0.06] px-3 py-2 text-[12px] text-bad">
          {job.error}
        </p>
      )}

      {job?.log_tail?.length ? (
        <>
          <button
            onClick={() => setShowLog((v) => !v)}
            className="mt-4 text-[12px] text-muted transition hover:text-[#c9c9d2]"
          >
            {showLog ? "Hide" : "Show"} agent log
          </button>
          {showLog && (
            <pre
              className="thin-scroll mt-2 max-h-56 overflow-auto rounded-lg border border-edge bg-[#0b0b0d]
                         p-3 font-mono text-[11px] leading-relaxed text-[#8a8a96]"
            >
              {job.log_tail.join("\n")}
            </pre>
          )}
        </>
      ) : null}
    </section>
  );
}
