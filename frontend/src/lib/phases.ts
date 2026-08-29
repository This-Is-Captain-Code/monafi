import type { Job } from "./types";

export type PhaseState = "pending" | "active" | "done" | "failed";

export type Phase = {
  key: string;
  title: string;
  hint: string;
  state: PhaseState;
  detail?: string;
};

/**
 * The bot emits fine-grained STEP names; a rider wants to know which of five
 * things is happening. This folds one into the other.
 */
const STEP_PHASE: Record<string, string> = {
  resolved: "resolve",
  home_loaded: "counter",
  city_delhi: "counter",
  widget_loaded: "counter",
  stations_chip_check_soft: "counter",
  stations_set: "counter",
  checkout_loaded: "fare",
  checkout_filled: "fare",
  fare_seen: "fare",
  payment_page: "card",
  card_form_probed: "card",
  card_filled: "card",
  securely_pay: "card",
  otp_modal: "card",
  payment_success: "ticket",
  ticket_page: "ticket",
};

const ORDER = ["paid", "resolve", "counter", "fare", "card", "ticket"];

const META: Record<string, { title: string; hint: string }> = {
  paid:    { title: "Fare debited",      hint: "Taken from your escrowed MON balance" },
  resolve: { title: "Route resolved",    hint: "Free text matched to DMRC station names" },
  counter: { title: "At the counter",    hint: "Agent opens the metro widget and sets your route" },
  fare:    { title: "Fare quoted",       hint: "Ticket priced at checkout" },
  card:    { title: "Card charged",      hint: "Agent pays the fare with its card" },
  ticket:  { title: "Ticket issued",     hint: "DMRC QR extracted and handed to you" },
};

export function phasesFor(job: Job | null, paid: boolean): Phase[] {
  const reached = new Set<string>();
  if (paid) reached.add("paid");

  for (const raw of job?.steps ?? []) {
    const p = STEP_PHASE[raw.trim()];
    if (p) reached.add(p);
  }

  const failed = job?.status === "failed";
  const finished = job?.status === "done";

  // The last phase we have evidence for is the frontier; the next one is active.
  let frontier = -1;
  ORDER.forEach((k, i) => {
    if (reached.has(k)) frontier = i;
  });

  return ORDER.map((key, i): Phase => {
    let state: PhaseState = "pending";
    if (reached.has(key)) state = "done";
    else if (i === frontier + 1 && !finished) state = failed ? "failed" : "active";

    let detail: string | undefined;
    if (key === "resolve" && job?.from && job?.to) detail = `${job.from} → ${job.to}`;
    if (key === "fare" && job?.amount_to_pay) detail = `₹${job.amount_to_pay}`;
    if (key === "card" && job?.status === "waiting_otp") detail = "Bank verification in progress";
    if (key === "ticket" && job?.ticket?.dmrc_ticket_id)
      detail = `#${job.ticket.dmrc_ticket_id.slice(-8)}`;

    return { key, ...META[key], state, detail };
  });
}

export const isTerminal = (s?: string) =>
  s === "done" || s === "failed" || s === "dry_run_ok";
