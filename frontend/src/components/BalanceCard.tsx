"use client";

import { useEffect, useRef, useState } from "react";
import { parseEther } from "viem";
import {
  useAccount,
  useBalance as useWalletBalance,
  useSendTransaction,
  useWaitForTransactionReceipt,
} from "wagmi";
import { useQueryClient } from "@tanstack/react-query";
import { TREASURY, hasTreasury, monad, txUrl } from "@/lib/chain";
import { fmtMon } from "@/lib/format";
import { useBalance } from "@/lib/hooks";
import { Link, Spinner, Wallet } from "./Icons";

const PRESETS = ["1", "2", "5"];

/**
 * Top up once; every booking afterwards spends from this. The MON itself sits
 * in the treasury wallet — this is the rider's claim on it.
 */
export function BalanceCard() {
  const { address, isConnected, chainId } = useAccount();
  const { data: info } = useBalance(address);
  const { data: wallet } = useWalletBalance({ address, chainId: monad.id });
  const qc = useQueryClient();

  const [amount, setAmount] = useState("1");
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<"idle" | "paying" | "confirming" | "crediting">("idle");
  const [error, setError] = useState<string | null>(null);

  const { sendTransactionAsync } = useSendTransaction();
  const [txHash, setTxHash] = useState<`0x${string}` | undefined>();
  const { data: receipt } = useWaitForTransactionReceipt({ hash: txHash });

  const credited = useRef<string | null>(null);
  const wrongChain = isConnected && chainId !== undefined && chainId !== monad.id;

  // Credit the ledger only once the transfer has actually settled.
  useEffect(() => {
    if (!txHash || !receipt || credited.current === txHash) return;
    if (receipt.status !== "success") {
      setError("Top-up reverted onchain.");
      setStage("idle");
      return;
    }
    credited.current = txHash;
    setStage("crediting");

    (async () => {
      try {
        const res = await fetch("/api/topup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ address, txHash }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(describe(data));
        await qc.invalidateQueries({ queryKey: ["balance", address] });
        setOpen(false);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setStage("idle");
      }
    })();
  }, [receipt, txHash, address, qc]);

  const topUp = async () => {
    setError(null);
    let wei: bigint;
    try {
      wei = parseEther(amount || "0");
    } catch {
      return;
    }
    if (wei <= 0n) return;

    setStage("paying");
    try {
      if (chainId !== monad.id) throw new Error("wrong_chain");
      const hash = await sendTransactionAsync({
        chainId: monad.id,
        to: TREASURY,
        value: wei,
      });
      setTxHash(hash);
      setStage("confirming");
    } catch (e) {
      const msg = (e as Error).message.split("\n")[0];
      setError(
        msg === "wrong_chain"
          ? `Switch your wallet to ${monad.name} first.`
          : /user rejected|denied/i.test(msg)
            ? "Top-up cancelled."
            : msg
      );
      setStage("idle");
    }
  };

  const balance = BigInt(info?.balance ?? "0");
  const price = BigInt(info?.pricePerRide ?? "0");
  const busy = stage !== "idle";

  return (
    <section className="card animate-risein p-6">
      <div className="flex items-start justify-between">
        <div>
          <p className="label">Your balance</p>
          <p className="mt-2 text-[42px] font-semibold leading-none tracking-tight">
            {fmtMon(balance)} <span className="text-[22px] text-muted">MON</span>
          </p>
          <p className="mt-2 text-[14.5px] text-muted">
            {price > 0n
              ? `${info?.ridesLeft ?? 0} ride${info?.ridesLeft === 1 ? "" : "s"} left · ${fmtMon(price)} MON each`
              : "—"}
          </p>
        </div>

        <div className="text-right">
          <p className="label">In wallet</p>
          <p className="mt-2 font-mono text-[15px] text-[#c9c9d2]">
            {wallet ? fmtMon(wallet.value, 3) : "—"} MON
          </p>
        </div>
      </div>

      {!hasTreasury ? (
        <p className="mt-5 rounded-xl border border-warn/25 bg-warn/[0.06] px-4 py-3 text-[14.5px] text-warn">
          No treasury address configured — top-ups are disabled.
        </p>
      ) : !open ? (
        <button
          className="btn-ghost mt-5 w-full"
          disabled={!isConnected}
          onClick={() => setOpen(true)}
        >
          <Wallet />
          {balance > 0n ? "Add funds" : "Top up to start"}
        </button>
      ) : (
        <>
          <div className="mt-5 flex gap-2">
            <div className="relative flex-1">
              <input
                className="input pr-16 font-mono"
                value={amount}
                inputMode="decimal"
                autoFocus
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
                placeholder="0.0"
              />
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[14.5px] text-muted">
                MON
              </span>
            </div>
            <button
              className="btn-primary min-w-[132px]"
              disabled={busy || wrongChain}
              onClick={topUp}
            >
              {busy && <Spinner />}
              {stage === "paying"
                ? "Confirm…"
                : stage === "confirming"
                  ? "Confirming…"
                  : stage === "crediting"
                    ? "Crediting…"
                    : "Top up"}
            </button>
          </div>

          <div className="mt-3 flex items-center gap-2">
            {PRESETS.map((p) => (
              <button
                key={p}
                onClick={() => setAmount(p)}
                className="rounded-lg border border-edge px-2.5 py-1 font-mono text-[12.5px] text-muted
                           transition hover:border-accent/40 hover:text-accent"
              >
                {p}
              </button>
            ))}
            {price > 0n && Number(amount) > 0 && (
              <span className="text-[12.5px] text-muted">
                ≈ {Math.floor(Number(parseEther(amount || "0") / price))} rides
              </span>
            )}
            <button
              className="ml-auto text-[13.5px] text-muted transition hover:text-[#c9c9d2]"
              onClick={() => setOpen(false)}
            >
              Cancel
            </button>
          </div>
        </>
      )}

      {wrongChain && (
        <p className="mt-3 text-[13.5px] text-warn">
          Your wallet is on another network — switch to {monad.name}.
        </p>
      )}

      {error && <p className="mt-3 text-[13.5px] text-bad">{error}</p>}

      {txHash && stage !== "idle" && (
        <a
          href={txUrl(txHash)}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex items-center gap-1.5 text-[13.5px] text-accent hover:underline"
        >
          View top-up <Link />
        </a>
      )}
    </section>
  );
}

function describe(data: { error?: string; info?: Record<string, string> }) {
  const i = data.info ?? {};
  const map: Record<string, string> = {
    topup_already_credited: "That payment is already in your balance.",
    payment_from_another_wallet: `The treasury was paid by ${i.paidTreasury ?? "?"}, but you are connected as ${i.claimedBy ?? "?"}.`,
    payment_to_wrong_address: `Payment went to ${i.sentTo ?? "?"}, not the treasury.`,
    payment_too_small: `Paid ${i.paid ?? "?"} MON — the minimum top-up is ${i.required ?? "?"}.`,
    payment_not_confirmed: "The transfer has not confirmed yet.",
  };
  return map[data.error ?? ""] ?? data.error ?? "Top-up failed.";
}
