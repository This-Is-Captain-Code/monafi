"use client";

import { useState } from "react";
import { useAccount } from "wagmi";
import { WalletBar } from "@/components/WalletBar";
import { RideComposer } from "@/components/RideComposer";
import { RideProgress } from "@/components/RideProgress";
import { TicketCard } from "@/components/TicketCard";
import { useConfig, useJob } from "@/lib/hooks";
import { isTerminal } from "@/lib/phases";
import { monad } from "@/lib/chain";

export default function Home() {
  const { isConnected } = useAccount();
  const { data: config } = useConfig();
  const [ride, setRide] = useState<{ jobId: string; txHash: string } | null>(null);

  const { data } = useJob(ride?.jobId);
  const job = data?.job ?? null;
  const finished = isTerminal(job?.status);

  const cancel = async () => {
    if (!ride) return;
    await fetch(`/api/ride/${ride.jobId}`, { method: "DELETE" });
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col gap-5 px-5 py-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">
            mona<span className="text-accent">fi</span>
          </h1>
          <p className="text-[12px] text-muted">pay everywhere for everything</p>
        </div>
        <WalletBar />
      </header>

      {!ride && (
        <section className="card animate-risein overflow-hidden">
          <div className="border-b border-edge px-6 py-5">
            <p className="text-[15px] font-medium leading-relaxed">
              Deposit crypto, get a Delhi Metro QR ticket.
            </p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
              An onchain balance, an agent, and a card — no bank account in between.
            </p>
          </div>
          <div className="grid grid-cols-3 divide-x divide-edge text-center">
            {[
              ["1", "Pay in MON"],
              ["2", "Agent books"],
              ["3", "QR in hand"],
            ].map(([n, label]) => (
              <div key={n} className="px-3 py-4">
                <p className="font-mono text-[11px] text-accent">{n}</p>
                <p className="mt-1 text-[12px] text-[#c9c9d2]">{label}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {ride ? (
        <>
          {job?.status === "done" && job.ticket && <TicketCard job={job} />}
          <RideProgress
            job={job}
            txHash={ride.txHash}
            onCancel={finished ? undefined : cancel}
          />
          {finished && (
            <button className="btn-ghost w-full" onClick={() => setRide(null)}>
              Book another ride
            </button>
          )}
        </>
      ) : (
        <RideComposer
          config={config}
          onBooked={(jobId, txHash) => setRide({ jobId, txHash })}
        />
      )}

      <footer className="mt-auto flex items-center justify-between pt-4 text-[11px] text-muted">
        <span className="flex items-center gap-1.5">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              config?.backend.reachable ? "bg-ok" : "bg-bad"
            }`}
          />
          {config?.backend.reachable ? "agent online" : "agent offline"}
        </span>
        <span>{monad.name}</span>
      </footer>

      {!isConnected && (
        <p className="text-center text-[11px] text-muted">
          Needs an EVM wallet on {monad.name}.
        </p>
      )}
    </main>
  );
}
