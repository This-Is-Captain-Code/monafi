"use client";

import { useState } from "react";
import { useAccount } from "wagmi";
import { useQueryClient } from "@tanstack/react-query";
import { StationPicker } from "./StationPicker";
import { useBalance, useStations, type AppConfig } from "@/lib/hooks";
import { fmtMon } from "@/lib/format";
import { Arrow, Spinner } from "./Icons";

export function RideComposer({
  config,
  onBooked,
}: {
  config?: AppConfig;
  onBooked: (jobId: string) => void;
}) {
  const { address, isConnected } = useAccount();
  const { data: stations = [], isLoading } = useStations();
  const { data: info } = useBalance(address);
  const qc = useQueryClient();

  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [passengers, setPassengers] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const balance = BigInt(info?.balance ?? "0");
  const price = BigInt(info?.pricePerRide ?? "0");
  const cost = price * BigInt(passengers);
  const shortOnFunds = isConnected && Boolean(info) && balance < cost;

  const backendBusy = Boolean(config?.backend.health?.busy);
  const loggedIn = config?.backend.login?.logged_in !== false;

  const blocked =
    busy ||
    !isConnected ||
    !from.trim() ||
    !to.trim() ||
    shortOnFunds ||
    backendBusy ||
    !loggedIn;

  // No signature here — the rider paid once, at top-up.
  const book = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/ride", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from, to, passengers, address }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(describe(data));
      await qc.invalidateQueries({ queryKey: ["balance", address] });
      onBooked(data.jobId);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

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
              className={`h-8 w-8 rounded-lg text-[14.5px] font-semibold transition ${
                passengers === n ? "bg-accent/15 text-accent" : "text-muted hover:text-[#c9c9d2]"
              }`}
            >
              {n}
            </button>
          ))}
        </div>

        <span className="ml-auto text-right">
          <span className="block text-[19px] font-semibold">{fmtMon(cost)} MON</span>
          <span className="block text-[12.5px] text-muted">
            {fmtMon(balance)} MON available
          </span>
        </span>
      </div>

      <button className="btn-primary mt-6 w-full py-3.5 text-[16.5px]" disabled={blocked} onClick={book}>
        {busy && <Spinner />}
        {busy ? "Starting the agent…" : "Book with my balance"}
      </button>

      <p className="mt-3 text-center text-[13px] leading-relaxed text-muted">
        {!isConnected
          ? "Connect a wallet to book."
          : shortOnFunds
            ? `Not enough balance — this ride costs ${fmtMon(cost)} MON.`
            : !loggedIn
              ? "The agent's booking session is not active."
              : backendBusy
                ? "The agent is finishing another booking — one browser at a time."
                : "Debited from your balance. Refunded in full if the booking fails."}
      </p>

      {error && (
        <p className="mt-3 rounded-lg border border-bad/25 bg-bad/[0.06] px-3 py-2 text-[13.5px] text-bad">
          {error}
        </p>
      )}
    </section>
  );
}

function describe(data: { error?: string; need?: string; have?: string }) {
  const map: Record<string, string> = {
    insufficient_balance: "Not enough balance for this ride — top up first.",
    busy: "The agent is already running a booking. Try again in a moment.",
    login_required: "The agent's booking session expired.",
    station_resolution: "Could not resolve one of those station names.",
  };
  return map[data.error ?? ""] ?? data.error ?? "Booking failed.";
}
