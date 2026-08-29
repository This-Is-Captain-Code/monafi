"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useResolve } from "@/lib/hooks";
import type { Station } from "@/lib/types";

const LINE_COLOR: Record<string, string> = {
  Yellow: "#eab308",
  Blue: "#3b82f6",
  Red: "#ef4444",
  Green: "#22c55e",
  Violet: "#8b5cf6",
  Pink: "#ec4899",
  Magenta: "#d946ef",
  Grey: "#9ca3af",
  "Rapid Metro": "#14b8a6",
};

function LineDots({ lines }: { lines: string[] }) {
  return (
    <span className="flex shrink-0 items-center gap-1">
      {lines.slice(0, 3).map((l, i) => (
        <span
          key={`${l}-${i}`}
          title={l === "Rapid Metro" ? l : `${l} Line`}
          className="h-2 w-2 rounded-full ring-1 ring-black/40"
          style={{ background: LINE_COLOR[l] ?? "#6f6f7a" }}
        />
      ))}
    </span>
  );
}

/** Ranks on prefix, then word-start, then substring — so "raj" surfaces
 *  Rajiv Chowk ahead of stations that merely contain the letters. */
function score(station: Station, q: string) {
  const name = station.name.toLowerCase();
  if (name === q) return 0;
  if (name.startsWith(q)) return 1;
  if (name.split(/[\s-]+/).some((w) => w.startsWith(q))) return 2;
  if (name.includes(q)) return 3;
  return 99;
}

export function StationPicker({
  label,
  value,
  onChange,
  stations,
  placeholder,
  exclude,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  stations: Station[];
  placeholder: string;
  exclude?: string;
}) {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  const q = value.trim().toLowerCase();

  const matches = useMemo(() => {
    const pool = stations.filter((s) => s.name !== exclude);
    if (!q) return pool;
    return pool
      .map((s) => ({ s, r: score(s, q) }))
      .filter((x) => x.r < 99)
      .sort((a, b) => a.r - b.r || a.s.name.length - b.s.name.length)
      .map((x) => x.s);
  }, [q, stations, exclude]);

  // Nothing matched locally: "cp", "ndls", "sector 15" and typos all live in
  // the agent's resolver, not in the station names.
  const exact = stations.some((s) => s.name === value);
  const { data: resolved, isFetching } = useResolve(
    value.trim(),
    open && !exact && matches.length === 0
  );

  const suggestions: Station[] = useMemo(() => {
    if (matches.length > 0) return matches;
    const r = resolved?.resolved;
    if (!r) return [];

    const hits: { name: string; line?: string }[] = r.ok
      ? [{ name: r.name, line: r.line }]
      : (r.candidates ?? []);

    return hits
      .filter((h) => h.name !== exclude)
      .map((h, i) => {
        const known = stations.find((s) => s.name === h.name);
        if (known) return known;
        // The resolver is the authority on names; if one is not in our cached
        // list, offer it anyway rather than showing an empty dropdown.
        return {
          id: -1 - i,
          name: h.name,
          line: h.line ?? "",
          lines: (h.line ?? "").replace(/^Interchange:\s*/i, "").split(/\s+and\s+|,/).map((t) => t.replace(/\s*Line$/i, "").trim()).filter(Boolean),
          is_interchange: /interchange/i.test(h.line ?? ""),
        } satisfies Station;
      });
  }, [matches, resolved, stations, exclude]);

  useEffect(() => setCursor(0), [value]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const pick = (s: Station) => {
    onChange(s.name);
    setOpen(false);
  };

  const aliased = matches.length === 0 && suggestions.length > 0;
  const empty =
    open && q.length >= 2 && !exact && suggestions.length === 0 && !isFetching;

  return (
    <div ref={boxRef} className="relative">
      <label className="label">{label}</label>
      <input
        className="input mt-2"
        value={value}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (!open) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setCursor((c) => Math.min(c + 1, suggestions.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setCursor((c) => Math.max(c - 1, 0));
          } else if (e.key === "Enter" && suggestions[cursor]) {
            e.preventDefault();
            pick(suggestions[cursor]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />

      {open && (suggestions.length > 0 || isFetching || empty) && (
        <div
          className="thin-scroll absolute z-30 mt-2 max-h-[22rem] w-full overflow-y-auto rounded-xl
                     border border-edge bg-[#131317] p-1 shadow-2xl shadow-black/60"
        >
          <p className="sticky top-0 z-10 flex items-center justify-between bg-[#131317] px-3 py-1.5
                        text-[11.5px] uppercase tracking-[0.12em] text-muted">
            <span>
              {aliased
                ? resolved?.resolved.ok
                  ? "Matched by the agent"
                  : "Did you mean"
                : q
                  ? "Matches"
                  : "All stations"}
            </span>
            {suggestions.length > 0 && <span>{suggestions.length}</span>}
          </p>

          {isFetching && suggestions.length === 0 && (
            <p className="px-3 py-2.5 text-[14.5px] text-muted">Resolving…</p>
          )}

          {empty && (
            <p className="px-3 py-2.5 text-[14.5px] text-muted">No station matches that.</p>
          )}

          <ul>
            {suggestions.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  onMouseEnter={() => setCursor(i)}
                  onClick={() => pick(s)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition ${
                    i === cursor ? "bg-accent/12" : ""
                  }`}
                >
                  <LineDots lines={s.lines} />
                  <span className="flex-1 truncate text-[15.5px] text-white">{s.name}</span>
                  {s.is_interchange && (
                    <span className="shrink-0 rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[11.5px] text-muted">
                      interchange
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
