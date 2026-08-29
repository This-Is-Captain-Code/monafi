"use client";

import { useState } from "react";
import { useAccount } from "wagmi";
import { WalletBar } from "@/components/WalletBar";
import { MetroArt } from "@/components/MetroArt";
import { BalanceCard } from "@/components/BalanceCard";
import { RideComposer } from "@/components/RideComposer";
import { YieldCard } from "@/components/YieldCard";
import { IntegrationsCard } from "@/components/IntegrationsCard";
import { RideProgress } from "@/components/RideProgress";
import { TicketCard } from "@/components/TicketCard";
import { useConfig, useJob } from "@/lib/hooks";
import { isTerminal } from "@/lib/phases";
import { monad } from "@/lib/chain";

export default function Home() {
  const { isConnected } = useAccount();
  const { data: config } = useConfig();
  const [jobId, setJobId] = useState<string | null>(null);

  const { data } = useJob(jobId ?? undefined);
  const job = data?.job ?? null;
  const finished = isTerminal(job?.status);

  const cancel = async () => {
    if (!jobId) return;
    await fetch(`/api/ride/${jobId}`, { method: "DELETE" });
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[600px] flex-col px-5 py-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-[25px] font-semibold tracking-tight">
            mona<span className="text-accent">fi</span>
          </h1>
          <p className="text-[13.5px] text-muted">pay everywhere for everything</p>
        </div>
        <WalletBar />
      </header>

      <MetroArt />

      <div className="flex flex-col gap-5">
        {jobId ? (
          <>
            {job?.status === "done" && job.ticket && <TicketCard job={job} />}
            <RideProgress job={job} onCancel={finished ? undefined : cancel} />
            {finished && (
              <button className="btn-ghost w-full" onClick={() => setJobId(null)}>
                Book another ride
              </button>
            )}
          </>
        ) : (
          <>
            <BalanceCard />
            <RideComposer config={config} onBooked={setJobId} />
            <YieldCard />
            <IntegrationsCard />
          </>
        )}
      </div>

      <footer className="mt-auto flex items-center justify-between pt-8 text-[12.5px] text-muted">
        <span className="flex items-center gap-1.5">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              config?.backend.reachable ? "bg-ok" : "bg-bad"
            }`}
          />
          {config?.backend.reachable ? "agent online" : "agent offline"}
        </span>
        <span>{isConnected ? monad.name : `Needs a wallet on ${monad.name}`}</span>
      </footer>
    </main>
  );
}
