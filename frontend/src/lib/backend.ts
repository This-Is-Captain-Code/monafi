import "server-only";

/**
 * Server-side client for the metro agent API. The bearer key never leaves the
 * Next.js server — the browser only ever talks to /api/* routes in this app.
 */

const BASE =
  process.env.MONAD_API_BASE ?? "https://monad.opengotchi.pet/api/v1";
const KEY = process.env.MONAD_API_KEY ?? "";

export class BackendError extends Error {
  constructor(
    readonly status: number,
    readonly detail: unknown
  ) {
    super(
      typeof detail === "string"
        ? detail
        : ((detail as { error?: string })?.error ?? `backend ${status}`)
    );
  }
}

async function call<T>(
  path: string,
  init: RequestInit & { raw?: boolean } = {}
): Promise<T> {
  if (!KEY) throw new BackendError(500, "api_key_not_configured");

  const res = await fetch(BASE + path, {
    ...init,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${KEY}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
  });

  if (!res.ok) {
    let detail: unknown;
    try {
      detail = (await res.json()).detail;
    } catch {
      detail = await res.text().catch(() => `backend ${res.status}`);
    }
    throw new BackendError(res.status, detail);
  }
  return (init.raw ? res : await res.json()) as T;
}

export const backend = {
  health: () => call<Record<string, unknown>>("/healthz"),

  stations: () =>
    call<{ city: string; count: number; stations: unknown[] }>(
      "/metro/stations"
    ),

  resolveOne: (q: string) =>
    call<{ query: string; resolved: unknown }>(
      `/metro/stations?q=${encodeURIComponent(q)}`
    ),

  resolvePair: (from: string, to: string) =>
    call<Record<string, unknown>>(
      `/metro/stations/resolve?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
    ),

  loginStatus: () => call<Record<string, unknown>>("/metro/login"),

  book: (body: {
    from: string;
    to: string;
    passengers?: number;
    pay?: "card" | "upi";
    dry_run?: boolean;
  }) =>
    call<{ job_id: string; status: string }>("/metro/book", {
      method: "POST",
      body: JSON.stringify({ passengers: 1, pay: "card", ...body }),
    }),

  job: (id: string, includeQr = false) =>
    call<Record<string, unknown>>(
      `/metro/jobs/${encodeURIComponent(id)}${includeQr ? "?include_qr=true" : ""}`
    ),

  jobs: (limit = 20) =>
    call<Record<string, unknown>>(`/metro/jobs?limit=${limit}`),

  otp: (id: string, otp: string) =>
    call<Record<string, unknown>>(
      `/metro/jobs/${encodeURIComponent(id)}/otp`,
      { method: "POST", body: JSON.stringify({ otp }) }
    ),

  cancel: (id: string) =>
    call<Record<string, unknown>>(`/metro/jobs/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  file: (id: string, name: string) =>
    call<Response>(
      `/metro/jobs/${encodeURIComponent(id)}/files/${encodeURIComponent(name)}`,
      { raw: true }
    ),
};
