import "server-only";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { Redis } from "@upstash/redis";
import type { Entry } from "./ledger";

/**
 * Where the ledger actually lives.
 *
 * On one long-lived server a file is fine. On serverless it is not: each
 * instance gets its own memory and its own disk, so a balance written by one
 * lambda is invisible to the next — the balance appears to flicker to zero.
 * When Redis credentials are present every instance reads the same ledger.
 */

export type Store = {
  kind: "redis" | "file";
  entries(address: string): Promise<Entry[]>;
  /** Runs `fn` with exclusive access to one address's rows. */
  transact<T>(address: string, fn: (rows: Entry[], push: (e: Entry) => void) => T): Promise<T>;
  /** Global scan, used only for the tx-replay guard. */
  hasTopup(txHash: string): Promise<boolean>;
  markTopup(txHash: string): Promise<boolean>;
  /** A hold is looked up by job id, which is not an address — so the job to
   *  address mapping has to be shared too, or refunds break across instances. */
  linkJob(jobId: string, address: string): Promise<void>;
  jobAddress(jobId: string): Promise<string | null>;
  /** Persist in-place edits made inside `transact` (an append-only log still
   *  needs this when a row's job id is corrected). */
  rewrite(address: string): Promise<void>;
};

const url =
  process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL ?? "";
const token =
  process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN ?? "";

const key = (a: string) => `mf:entries:${a.toLowerCase()}`;
const lockKey = (a: string) => `mf:lock:${a.toLowerCase()}`;
const txKey = (h: string) => `mf:tx:${h.toLowerCase()}`;
const jobKey = (j: string) => `mf:job:${j}`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function redisStore(): Store {
  const redis = new Redis({ url, token });

  /** Amounts are wei-scale; Lua would round them, so the arithmetic stays in
   *  JS BigInt and a short lock provides the atomicity instead. */
  async function withLock<T>(address: string, fn: () => Promise<T>): Promise<T> {
    const k = lockKey(address);
    const tok = randomUUID();
    for (let i = 0; i < 60; i++) {
      const got = await redis.set(k, tok, { nx: true, px: 5000 });
      if (got) {
        try {
          return await fn();
        } finally {
          await redis.eval(
            "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end",
            [k],
            [tok]
          );
        }
      }
      await sleep(50);
    }
    throw new Error("ledger_locked");
  }

  const read = async (address: string) => {
    const rows = await redis.lrange<Entry | string>(key(address), 0, -1);
    return rows.map((r) => (typeof r === "string" ? (JSON.parse(r) as Entry) : r));
  };

  return {
    kind: "redis",
    entries: read,
    transact: (address, fn) =>
      withLock(address, async () => {
        const rows = await read(address);
        const pending: Entry[] = [];
        const result = fn(rows, (e) => pending.push(e));
        if (pending.length) {
          await redis.rpush(key(address), ...pending.map((e) => JSON.stringify(e)));
        }
        return result;
      }),
    hasTopup: async (h) => (await redis.exists(txKey(h))) === 1,
    markTopup: async (h) => (await redis.set(txKey(h), "1", { nx: true })) !== null,
    linkJob: async (jobId, address) => {
      await redis.set(jobKey(jobId), address.toLowerCase());
    },
    jobAddress: async (jobId) => await redis.get<string>(jobKey(jobId)),
    rewrite: async (address) => {
      const rows = await read(address);
      const k = key(address);
      const p = redis.pipeline();
      p.del(k);
      if (rows.length) p.rpush(k, ...rows.map((e) => JSON.stringify(e)));
      await p.exec();
    },
  };
}

function fileStore(): Store {
  const FILE =
    process.env.LEDGER_FILE ??
    (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
      ? "/tmp/monafi-ledger.json" // only writable path; still per-instance
      : join(process.cwd(), ".data", "ledger.json"));
  let cache: { entries: Entry[] } | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  const serialize = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = queue.then(fn, fn);
    queue = next.catch(() => {});
    return next;
  };

  async function load() {
    if (cache) return cache;
    try {
      const state = JSON.parse(await readFile(FILE, "utf8")) as { entries: Entry[] };
      for (const e of state.entries) if (!e.asset) e.asset = "MON";
      cache = state;
    } catch {
      cache = { entries: [] };
    }
    return cache;
  }

  async function persist(state: { entries: Entry[] }) {
    await mkdir(dirname(FILE), { recursive: true });
    const tmp = `${FILE}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(state, null, 2), "utf8");
    await rename(tmp, FILE);
  }

  const forAddress = (rows: Entry[], a: string) =>
    rows.filter((e) => e.address === a.toLowerCase());

  return {
    kind: "file",
    entries: async (address) => forAddress((await load()).entries, address),
    transact: (address, fn) =>
      serialize(async () => {
        const state = await load();
        const pending: Entry[] = [];
        const result = fn(forAddress(state.entries, address), (e) => pending.push(e));
        if (pending.length) {
          state.entries.push(...pending);
          await persist(state);
        }
        return result;
      }),
    hasTopup: async (h) =>
      (await load()).entries.some(
        (e) => e.kind === "topup" && e.txHash?.toLowerCase() === h.toLowerCase()
      ),
    markTopup: async () => true, // the entry itself is the guard here
    linkJob: async () => {}, // one file holds every row; a scan finds it
    jobAddress: async (jobId) =>
      (await load()).entries.find((e) => e.kind === "hold" && e.jobId === jobId)
        ?.address ?? null,
    rewrite: async () => {
      const state = await load();
      await persist(state);
    },
  };
}

export const store: Store = url && token ? redisStore() : fileStore();

export const usingSharedStore = store.kind === "redis";

if (!usingSharedStore && process.env.NODE_ENV === "production") {
  // Serverless gives every instance its own memory and disk, so a file-backed
  // ledger makes balances flicker to zero as requests land on different
  // lambdas. This is the single most damaging way to misconfigure the app.
  console.warn(
    "[ledger] No shared store configured — using a local file.\n" +
      "[ledger] Safe only on ONE long-lived server. On Vercel or any\n" +
      "[ledger] multi-instance host, balances WILL read as zero at random.\n" +
      "[ledger] Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN\n" +
      "[ledger] (or KV_REST_API_URL / KV_REST_API_TOKEN)."
  );
}
