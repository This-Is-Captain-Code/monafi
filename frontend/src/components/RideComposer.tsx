"use client";

import { useEffect, useRef, useState } from "react";
import { useAccount } from "wagmi";
import { useQueryClient } from "@tanstack/react-query";
import { StationPicker } from "./StationPicker";
import { useBalance, useStations, type AppConfig, readJson } from "@/lib/hooks";
import { ASSETS, ASSET_IDS, fmtAsset, type AssetId } from "@/lib/assets";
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
  const [asset, setAsset] = useState<AssetId>("MON");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const row = info?.balances?.[asset];
  const balance = BigInt(row?.balance ?? "0");
  const price = BigInt(row?.pricePerRide ?? "0");
  const cost = price * BigInt(passengers);

  // Land on whichever balance can actually cover a ride, so the rider is not
  // told they are short while the other token sits funded.
  const autoPicked = useRef(false);
  useEffect(() => {
    if (autoPicked.current || !info) return;
    const funded = ASSET_IDS.find((id) => {
      const r = info.balances[id];
      return r && BigInt(r.balance) >= BigInt(r.pricePerRide) && BigInt(r.pricePerRide) > 0n;
    });
    if (funded && funded !== asset) setAsset(funded);
    autoPicked.current = true;
  }, [info, asset]);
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
        body: JSON.stringify({ from, to, passengers, address, asset }),
      });
      const data = await readJson(res);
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
          <span className="block text-[19px] font-semibold">
            {fmtAsset(asset, cost)} {ASSETS[asset].symbol}
          </span>
          <span className="block text-[12.5px] text-muted">
            {fmtAsset(asset, balance)} available
          </span>
        </span>
      </div>

      <div className="mt-4 flex gap-1 rounded-xl border border-edge bg-[#0e0e10] p-1">
        {ASSET_IDS.map((id) => (
          <button
            key={id}
            onClick={() => setAsset(id)}
            className={`flex-1 rounded-lg py-2 text-[13.5px] font-semibold transition ${
              asset === id ? "bg-accent/15 text-accent" : "text-muted hover:text-[#c9c9d2]"
            }`}
          >
            Pay in {ASSETS[id].symbol}
          </button>
        ))}
      </div>

      <button className="btn-primary mt-3 w-full py-3.5 text-[16.5px]" disabled={blocked} onClick={book}>
        {busy && <Spinner />}
        {busy ? "Starting the agent…" : "Book with my balance"}
      </button>

      <p className="mt-3 text-center text-[13px] leading-relaxed text-muted">
        {!isConnected
          ? "Connect a wallet to book."
          : shortOnFunds
            ? `Not enough ${ASSETS[asset].symbol} — this ride costs ${fmtAsset(asset, cost)}.`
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
