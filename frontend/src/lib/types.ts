export type Station = {
  id: number;
  name: string;
  line: string;
  lines: string[];
  is_interchange: boolean;
};

export type JobStatus =
  | "starting"
  | "running"
  | "waiting_otp"
  | "dry_run_ok"
  | "done"
  | "failed";

export type Ticket = {
  dmrc_ticket_id: string;
  fare: string;
  tickets: number;
  validity: string;
  from: string;
  to: string;
  ticket_url?: string;
  booked_at?: string;
  qr_payload?: string;
  qr_format?: string;
  qr_png?: string;
};

export type Job = {
  id: string;
  kind: "book" | "login";
  started_at?: string;
  finished_at?: string | null;
  status: JobStatus;
  error?: string | null;
  from?: string;
  to?: string;
  passengers?: number;
  fare?: { pay?: string; original?: string } | null;
  amount_to_pay?: string | null;
  steps?: string[];
  ticket?: Ticket | null;
  log_tail?: string[];
  files?: string[];
};

export type Resolved =
  | {
      ok: true;
      name: string;
      score: number;
      line: string;
      lines: string[];
      is_interchange: boolean;
      method: string;
    }
  | {
      ok: false;
      reason: "empty" | "ambiguous" | "no_match";
      candidates: { name: string; line: string; score: number }[];
    };
