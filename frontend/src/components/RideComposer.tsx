"use client";

import { useEffect, useRef, useState } from "react";
import { parseEther } from "viem";
import {
  useAccount,
  useBalance,
  useSendTransaction,
  useSwitchChain,
  useWaitForTransactionReceipt,
} from "wagmi";
import { StationPicker } from "./StationPicker";
import { useStations, type AppConfig } from "@/lib/hooks";
import { TREASURY, hasTreasury, monad } from "@/lib/chain";
import { fmtMon } from "@/lib/format";
import { Arrow, Spinner } from "./Icons";

type Stage = "idle" | "paying" | "confirming" | "booking";

export function RideComposer({
  config,
  onBooked,
}: {
  config?: AppConfig;
  onBooked: (jobId: string, txHash: string) => void;
}) {
  // account.chainId is the wallet's actual network. useChainId() reports the
  // config's chain, which with a single-chain config would always say Monad.
  const { address, isConnected, chainId } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const { data: stations = [], isLoading } = useStations();
  // Pin the read to Monad: on any other chain this would report that chain's
  // native balance and label it MON.
  const { data: bal } = useBalance({ address, chainId: monad.id });

  const wrongChain = isConnected && chainId !== undefined && chainId !== monad.id;

  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [passengers, setPassengers] = useState(1);
  const [stage, setStage] = useState<Stage>("idle");
  const [error, setError] = useState<string | null>(null);

  const price = config?.priceMon ?? "0.5";
  const totalWei = (() => {
    try {
      return parseEther(price) * BigInt(passengers);
    } catch {
      return 0n;
    }
  })();

  const { sendTransactionAsync } = useSendTransaction();
  const [txHash, setTxHash] = useState<`0x${string}` | undefined>();
  const { data: receipt, isError: receiptFailed } = useWaitForTransactionReceipt({
    hash: txHash,
  });

  // Once the payment lands, hand the tx to the server and let it start the bot.
  const booked = useRef(false);
  useEffect(() => {
    if (!txHash || !receipt || booked.current) return;
    if (receipt.status !== "success") {
      setError("Payment reverted onchain.");
      setStage("idle");
      return;
    }
    booked.current = true;
    setStage("booking");

    (async () => {
      try {
        const res = await fetch("/api/ride", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ from, to, passengers, address, txHash }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(describe(data));
        onBooked(data.jobId, txHash);
      } catch (e) {
        setError((e as Error).message);
        setStage("idle");
        booked.current = false;
      }
    })();
  }, [receipt, txHash, from, to, passengers, address, onBooked]);

  useEffect(() => {
    if (receiptFailed) {
      setError("Could not confirm the payment.");
      setStage("idle");
    }
  }, [receiptFailed]);

  const pay = async () => {
    setError(null);
    setStage("paying");
    try {
      // Never let this build a transfer on whatever chain the wallet happens to
      // be on — the same amount of ETH is worth vastly more than the fare.
      if (chainId !== monad.id) await switchChainAsync({ chainId: monad.id });

      const hash = await sendTransactionAsync({
        chainId: monad.id,
        to: TREASURY,
        value: totalWei,
      });
      setTxHash(hash);
      setStage("confirming");
    } catch (e) {
      const msg = (e as Error).message.split("\n")[0];
      setError(
        /user rejected|denied/i.test(msg)
          ? "Payment cancelled."
          : /chain|network/i.test(msg)
            ? `Switch your wallet to ${monad.name} to pay.`
            : msg
      );
      setStage("idle");
    }
  };

  const backendBusy = Boolean(config?.backend.health?.busy);
  const loggedIn = config?.backend.login?.logged_in !== false;
  const shortOnFunds = Boolean(bal && bal.value < totalWei);

  const blocked =
    stage !== "idle" ||
    !isConnected ||
    wrongChain ||
    !hasTreasury ||
    !from.trim() ||
    !to.trim() ||
    backendBusy ||
    !loggedIn ||
    shortOnFunds;

  return (
    <section className="card animate-risein p-6">
      <p className="label">Where to?</p>

      <div className="mt-4 grid gap-3">
        <StationPicker
          label="From"
          value={from}
          onChange={setFrom}
          stations={stations}
          exclude={to}
          placeholder={isLoading ? "Loading stations…" : "Rajiv Chowk, cp, ndls…"}
        />

        <div className="-my-1 flex justify-center">
          <button
            onClick={() => {
              setFrom(to);
              setTo(from);
            }}
            title="Swap"
            className="grid h-8 w-8 place-items-center rounded-full border border-edge bg-panel
                       text-muted transition hover:border-accent/40 hover:text-accent"
          >
            <Arrow className="h-3.5 w-3.5 rotate-90" />
          </button>
        </div>

        <StationPicker
          label="To"
          value={to}
          onChange={setTo}
          stations={stations}
          exclude={from}
          placeholder="Hauz Khas, huda city centre…"
        />
      </div>

      <div className="mt-5 flex items-center gap-3">
        <span className="label">Riders</span>
        <div className="flex items-center gap-1 rounded-xl border border-edge bg-[#0e0e10] p-1">
          {[1, 2, 3, 4].map((n) => (
            <button
              key={n}
              onClick={() => setPassengers(n)}
              className={`h-8 w-8 rounded-lg text-[13px] font-semibold transition ${
                passengers === n ? "bg-accent/15 text-accent" : "text-muted hover:text-[#c9c9d2]"
              }`}
            >
              {n}
            </button>
          ))}
        </div>

        <span className="ml-auto text-right">
          <span className="block text-[17px] font-semibold">{fmtMon(totalWei)} MON</span>
          <span className="block text-[11px] text-muted">
            {bal ? `${fmtMon(bal.value, 3)} MON in wallet` : "—"}
          </span>
        </span>
      </div>

      <button className="btn-primary mt-6 w-full py-3.5 text-[15px]" disabled={blocked} onClick={pay}>
        {stage !== "idle" && <Spinner />}
        {stage === "paying"
          ? "Confirm in your wallet…"
          : stage === "confirming"
            ? "Confirming on Monad…"
            : stage === "booking"
              ? "Starting the agent…"
              : `Pay ${fmtMon(totalWei)} MON & book`}
      </button>

      <p className="mt-3 text-center text-[11.5px] leading-relaxed text-muted">
        {!isConnected
          ? "Connect a wallet to book."
          : wrongChain
            ? `Your wallet is on another network — switch to ${monad.name} to pay in MON.`
            : !hasTreasury
              ? "No treasury address configured."
              : shortOnFunds
                ? "Not enough MON in your wallet for this ride."
                : !loggedIn
                  ? "The agent's booking session is not active."
                  : backendBusy
                    ? "The agent is finishing another booking — one browser at a time."
                    : "Your MON pays us; we put the fare on a card and hand you the QR."}
      </p>

      {error && (
        <p className="mt-3 rounded-lg border border-bad/25 bg-bad/[0.06] px-3 py-2 text-[12px] text-bad">
          {error}
        </p>
      )}
    </section>
  );
}

function describe(data: { error?: string; info?: Record<string, string> }) {
  const i = data.info ?? {};
  const map: Record<string, string> = {
    payment_from_another_wallet: `The treasury was paid by ${i.paidTreasury ?? "?"}, but you are connected as ${i.claimedBy ?? "?"} — book from the wallet that sent the MON.`,
    payment_too_small: `Paid ${i.paid ?? "?"} MON, this ride needs ${i.required ?? "?"}.`,
    payment_to_wrong_address: `Payment went to ${i.sentTo ?? "?"}, not the treasury.`,
    payment_already_used: "That payment has already bought a ticket.",
    payment_not_confirmed: "Payment has not confirmed yet.",
    busy: "The agent is already running a booking. Try again in a moment.",
    login_required: "The agent's booking session expired.",
    station_resolution: "Could not resolve one of those station names.",
  };
  return map[data.error ?? ""] ?? data.error ?? "Booking failed.";
}
