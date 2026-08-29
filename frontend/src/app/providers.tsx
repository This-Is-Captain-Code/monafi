"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
// Import from the wagmi root, not wagmi/connectors — that barrel drags in the
// whole Base Account SDK for connectors this app never offers.
import { WagmiProvider, createConfig, http, injected } from "wagmi";
import { monad, MONAD_RPC_URL } from "@/lib/chain";

const config = createConfig({
  chains: [monad],
  connectors: [injected({ shimDisconnect: true })],
  transports: { [monad.id]: http(MONAD_RPC_URL) },
  ssr: true,
});

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
      })
  );

  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
}
