"use client";

import { useState } from "react";
import type { Job } from "@/lib/types";
import { downloadTicket } from "@/lib/ticketImage";
import { Arrow, Check, Download, Link, Spinner } from "./Icons";

export function TicketCard({ job }: { job: Job }) {
  const t = job.ticket;
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  if (!t) return null;

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await downloadTicket(job);
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <section className="animate-risein overflow-hidden rounded-2xl border border-ok/25 bg-panel">
      <div className="flex items-center gap-2 border-b border-edge bg-ok/[0.07] px-6 py-3">
        <Check className="h-4 w-4 text-ok" />
        <span className="text-[14.5px] font-semibold text-ok">Ticket in hand</span>
        <span className="ml-auto text-[13.5px] text-muted">{t.validity}</span>
      </div>

      <div className="flex flex-col gap-6 p-6 sm:flex-row">
        <div className="mx-auto shrink-0 rounded-xl bg-white p-3">
          {/* The gate scans the DMRC payload itself, so show the bot's exact PNG. */}
          <img
            src={`/api/ride/${job.id}/qr`}
            alt="DMRC ticket QR"
            width={188}
            height={188}
            className="h-[188px] w-[188px]"
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[19px] font-semibold">
            <span className="truncate">{t.from}</span>
            <Arrow className="h-4 w-4 shrink-0 text-accent" />
            <span className="truncate">{t.to}</span>
          </div>

          <dl className="mt-5 space-y-2.5 text-[14.5px]">
            {[
              ["Fare paid", `₹${t.fare}`],
              ["Tickets", String(t.tickets)],
              ["DMRC id", t.dmrc_ticket_id],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="text-muted">{k}</dt>
                <dd className="truncate font-mono text-[#dcdce2]">{v}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-5 flex flex-wrap gap-2">
            <button className="btn-primary px-3 py-2 text-[13.5px]" disabled={saving} onClick={save}>
              {saving ? <Spinner className="h-3.5 w-3.5" /> : <Download />}
              {saving ? "Preparing…" : "Download ticket"}
            </button>
            <button
              className="btn-ghost px-3 py-2 text-[13.5px]"
              onClick={() => copy(t.ticket_url ?? t.dmrc_ticket_id)}
            >
              {copied ? "Copied" : "Copy ticket link"}
            </button>
            {t.ticket_url && (
              <a
                href={t.ticket_url}
                target="_blank"
                rel="noreferrer"
                className="btn-ghost px-3 py-2 text-[13.5px]"
              >
                View ticket <Link />
              </a>
            )}
          </div>

          {saveError && (
            <p className="mt-3 text-[13.5px] text-bad">Could not build the image: {saveError}</p>
          )}

          <p className="mt-4 text-[13px] leading-relaxed text-muted">
            DMRC QR tickets are transferable — this code scans at the gate from any
            device it is shown on.
          </p>
        </div>
      </div>
    </section>
  );
}
