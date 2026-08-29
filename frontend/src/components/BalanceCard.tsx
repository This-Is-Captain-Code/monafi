"use client";

import { useEffect, useRef, useState } from "react";
import { erc20Abi } from "viem";
import {
  useAccount,
  useBalance as useWalletBalance,
  useReadContract,
  useSendTransaction,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { useQueryClient } from "@tanstack/react-query";
import { TREASURY, hasTreasury, monad, txUrl } from "@/lib/chain";
import { ASSETS, ASSET_IDS, fmtAsset, toUnits, type AssetId } from "@/lib/assets";
import { useBalance, readJson } from "@/lib/hooks";
import { Link, Spinner, Wallet } from "./Icons";

const PRESETS: Record<AssetId, string[]> = {
  MON: ["1", "2", "5"],
  USDC: ["5", "10", "25"],
};

/**
 * Top up once in whichever token you hold; every booking afterwards spends from
 * that balance. MON moves as a native transfer, USDC as an ERC-20 transfer —
 * one signature either way, no approval step.
 */
export function BalanceCard() {
  const { address, isConnected, chainId } = useAccount();
  const { data: info } = useBalance(address);
  const qc = useQueryClient();

  const [asset, setAsset] = useState<AssetId>("MON");
  const [amount, setAmount] = useState("1");
  const [open, setOpen] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [recoverHash, setRecoverHash] = useState("");
  const [recoverNote, setRecoverNote] = useState<string | null>(null);
  const [stage, setStage] = useState<"idle" | "paying" | "confirming" | "crediting">("idle");
  const [error, setError] = useState<string | null>(null);

  const meta = ASSETS[asset];
  const row = info?.balances?.[asset];
  const balance = BigInt(row?.balance ?? "0");
  const price = BigInt(row?.pricePerRide ?? "0");

  // What the rider actually holds, per asset.
  const { data: nativeWallet } = useWalletBalance({ address, chainId: monad.id });
  const { data: tokenWallet } = useReadContract({
    address: meta.address,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId: monad.id,
    query: { enabled: Boolean(meta.address && address) },
  });
  const walletHas = meta.address ? ((tokenWallet as bigint) ?? 0n) : (nativeWallet?.value ?? 0n);

  const { sendTransactionAsync } = useSendTransaction();
  const { writeContractAsync } = useWriteContract();
  const [txHash, setTxHash] = useState<`0x${string}` | undefined>();
  const { data: receipt } = useWaitForTransactionReceipt({ hash: txHash });

  const credited = useRef<string | null>(null);
  const wrongChain = isConnected && chainId !== undefined && chainId !== monad.id;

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
          body: JSON.stringify({ address, txHash, asset }),
        });
        const data = await readJson(res);
        if (!res.ok) throw new Error(describe(data));
        await qc.invalidateQueries({ queryKey: ["balance", address] });
        setOpen(false);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setStage("idle");
      }
    })();
  }, [receipt, txHash, address, asset, qc]);

  const topUp = async () => {
    setError(null);
    let units: bigint;
    try {
      units = toUnits(asset, amount || "0");
    } catch {
      return;
    }
    if (units <= 0n) return;

    setStage("paying");
    try {
      if (chainId !== monad.id) throw new Error("wrong_chain");

      const hash = meta.address
        ? await writeContractAsync({
            chainId: monad.id,
            address: meta.address,
            abi: erc20Abi,
            functionName: "transfer",
            args: [TREASURY, units],
          })
        : await sendTransactionAsync({ chainId: monad.id, to: TREASURY, value: units });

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

  const busy = stage !== "idle";

  /** Credit a transfer that already settled — a top-up whose crediting failed
   *  the first time is claimable, not lost. */
  const recover = async () => {
    setRecoverNote(null);
    setStage("crediting");
    try {
      const res = await fetch("/api/topup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address, txHash: recoverHash.trim(), asset }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(describe(data));
      await qc.invalidateQueries({ queryKey: ["balance", address] });
      setRecoverNote("Credited.");
      setRecoverHash("");
      setTimeout(() => setRecovering(false), 1200);
    } catch (e) {
      setRecoverNote((e as Error).message);
    } finally {
      setStage("idle");
    }
  };

  return (
    <section className="card animate-risein p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="label">Your balance</p>
          <p className="mt-2 text-[42px] font-semibold leading-none tracking-tight">
            {fmtAsset(asset, balance)}{" "}
            <span className="text-[22px] text-muted">{meta.symbol}</span>
          </p>
          <p className="mt-2 text-[14.5px] text-muted">
            {price > 0n
              ? `${row?.ridesLeft ?? 0} ride${row?.ridesLeft === 1 ? "" : "s"} left · ${fmtAsset(asset, price)} ${meta.symbol} each`
              : "—"}
          </p>
        </div>

        <div className="shrink-0 text-right">
          <p className="label">In wallet</p>
          <p className="mt-2 font-mono text-[15px] text-[#c9c9d2]">
            {fmtAsset(asset, walletHas, 3)}
          </p>
        </div>
      </div>

      {/* asset switch */}
      <div className="mt-5 flex gap-1 rounded-xl border border-edge bg-[#0e0e10] p-1">
        {ASSET_IDS.map((id) => {
          const b = BigInt(info?.balances?.[id]?.balance ?? "0");
          return (
            <button
              key={id}
              onClick={() => {
                setAsset(id);
                setAmount(PRESETS[id][0]);
                setError(null);
              }}
              className={`flex-1 rounded-lg py-2 text-[14px] font-semibold transition ${
                asset === id ? "bg-accent/15 text-accent" : "text-muted hover:text-[#c9c9d2]"
              }`}
            >
              {ASSETS[id].symbol}
              {b > 0n && (
                <span className="ml-1.5 text-[12px] opacity-70">{fmtAsset(id, b, 2)}</span>
              )}
            </button>
          );
        })}
      </div>

      {!hasTreasury ? (
        <p className="mt-4 rounded-xl border border-warn/25 bg-warn/[0.06] px-4 py-3 text-[14.5px] text-warn">
          No treasury address configured — top-ups are disabled.
        </p>
      ) : !open ? (
        <button
          className="btn-ghost mt-3 w-full"
          disabled={!isConnected}
          onClick={() => setOpen(true)}
        >
          <Wallet />
          {balance > 0n ? `Add ${meta.symbol}` : `Top up with ${meta.symbol}`}
        </button>
      ) : (
        <>
          <div className="mt-3 flex gap-2">
            <div className="relative flex-1">
              <input
                className="input pr-20 font-mono"
                value={amount}
                inputMode="decimal"
                autoFocus
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
                placeholder="0.0"
              />
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[14.5px] text-muted">
                {meta.symbol}
              </span>
            </div>
            <button
              className="btn-primary min-w-[140px]"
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
            {PRESETS[asset].map((p) => (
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
                ≈ {Math.floor(Number(toUnits(asset, amount || "0") / price))} rides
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

      {/* recovery: a transfer that landed but never got credited */}
      {isConnected && hasTreasury && (
        <div className="mt-3">
          {!recovering ? (
            <button
              onClick={() => setRecovering(true)}
              className="text-[13px] text-muted underline-offset-2 transition hover:text-accent hover:underline"
            >
              Already sent {meta.symbol}? Credit it here
            </button>
          ) : (
            <div className="rounded-xl border border-edge bg-[#0e0e10] p-3">
              <p className="text-[13px] text-muted">
                Paste the transaction hash of a transfer you already made to the
                treasury.
              </p>
              <div className="mt-2 flex gap-2">
                <input
                  className="input font-mono text-[13.5px]"
                  value={recoverHash}
                  autoFocus
                  spellCheck={false}
                  placeholder="0x…"
                  onChange={(e) => setRecoverHash(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && recover()}
                />
                <button
                  className="btn-primary min-w-[104px]"
                  disabled={busy || !/^0x[0-9a-fA-F]{64}$/.test(recoverHash.trim())}
                  onClick={recover}
                >
                  {busy && <Spinner />}
                  Credit
                </button>
              </div>
              {recoverNote && (
                <p
                  className={`mt-2 text-[13px] ${
                    recoverNote === "Credited." ? "text-ok" : "text-bad"
                  }`}
                >
                  {recoverNote}
                </p>
              )}
              <button
                onClick={() => {
                  setRecovering(false);
                  setRecoverNote(null);
                }}
                className="mt-2 text-[13px] text-muted transition hover:text-[#c9c9d2]"
              >
                Close
              </button>
            </div>
          )}
        </div>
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
    unknown_asset: "That token is not supported.",
    payment_from_another_wallet: `The treasury was paid by ${i.paidTreasury ?? "?"}, but you are connected as ${i.claimedBy ?? "?"}.`,
    payment_to_wrong_address: `No ${i.asset ?? "token"} reached the treasury in that transaction.`,
    payment_not_confirmed: "The transfer has not confirmed yet.",
  };
  return map[data.error ?? ""] ?? data.error ?? "Top-up failed.";
}
