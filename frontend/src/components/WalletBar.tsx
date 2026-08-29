"use client";

import { useAccount, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { monad } from "@/lib/chain";
import { shortAddr } from "@/lib/format";
import { Wallet } from "./Icons";

export function WalletBar() {
  const { address, isConnected, chainId } = useAccount();
  const { connect, connectors, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: switching } = useSwitchChain();

  const injected = connectors.find((c) => c.id === "injected") ?? connectors[0];
  const wrongChain = isConnected && chainId !== undefined && chainId !== monad.id;

  if (!isConnected) {
    return (
      <button
        className="btn-primary py-2.5 text-[14.5px]"
        disabled={isPending || !injected}
        onClick={() => injected && connect({ connector: injected })}
      >
        <Wallet />
        {isPending ? "Connecting…" : "Connect wallet"}
      </button>
    );
  }

  if (wrongChain) {
    return (
      <button
        className="btn-primary bg-warn py-2.5 text-[14.5px] text-ink shadow-none hover:bg-[#ffb945]"
        disabled={switching}
        onClick={() => switchChain({ chainId: monad.id })}
      >
        {switching ? "Switching…" : `Switch to ${monad.name}`}
      </button>
    );
  }

  return (
    <button
      onClick={() => disconnect()}
      title="Disconnect"
      className="group flex items-center gap-2.5 rounded-xl border border-edge bg-panel/60 px-3 py-2.5
                 text-[14.5px] font-medium text-[#c9c9d2] transition hover:border-[#33333b]"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-ok shadow-[0_0_8px_#3ecf8e]" />
      <span className="font-mono">{shortAddr(address)}</span>
      <span className="text-muted transition group-hover:text-bad">×</span>
    </button>
  );
}
