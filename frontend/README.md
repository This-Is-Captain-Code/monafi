# monafi — web

Deposit crypto, get a Delhi Metro QR ticket. An onchain balance, an agent, and a
card — no bank account in between.

## Flow

The rider signs **once**, to top up. Every ride after that spends from the
balance — no wallet prompt, no second transaction.

```
   TOP UP (once)
   rider's wallet ──MON on Monad──▶ treasury wallet   ← the escrow
                                        │
                          verified onchain, then credited
                                        ▼
                                   ledger balance

   EACH RIDE
   pick two stations ──▶ debit the fare from the balance
                                        │
                                        ▼
                          POST /metro/book ──▶ agent ──▶ headless browser
                                        │
                            poll /metro/jobs/{id} every 1.5s
                                        │
                        ┌───────────────┴───────────────┐
                     ticket                          failure
                        │                               │
                DMRC QR in hand                 debit released in full
```

The MON itself sits in the treasury wallet; the ledger records whose it is and
what they have spent. The agent drives the metro checkout with its own card and
hands back the ticket QR, which is transferable and scans at the gate from any
device.

## Running it

```bash
npm install
cp .env.example .env.local     # then fill it in
npm run dev                    # http://localhost:3000
```

### Environment

| variable | purpose |
|---|---|
| `MONAD_API_BASE` | agent API base URL |
| `MONAD_API_KEY` | agent API bearer token — **server-side only** |
| `NEXT_PUBLIC_MONAD_CHAIN_ID` | `143` (Monad mainnet). `10143` for testnet |
| `NEXT_PUBLIC_MONAD_RPC_URL` | Monad JSON-RPC endpoint |
| `NEXT_PUBLIC_MONAD_EXPLORER` | explorer base, used for tx links |
| `NEXT_PUBLIC_TREASURY_ADDRESS` | the escrow wallet riders top up — **required** |
| `NEXT_PUBLIC_RIDE_PRICE_MON` | flat price of one ride, in MON |
| `UPSTASH_REDIS_REST_URL` / `_TOKEN` | shared balance store — **required on Vercel** |
| `LEDGER_FILE` | file fallback when Redis is unset (single server only) |
| `NEXT_PUBLIC_RIDE_PRICE_USDC` | price of one ride in USDC |

The bearer token is read only inside route handlers (`src/lib/backend.ts` is
`server-only`). The browser never sees it and never talks to the agent API
directly — every call goes through this app's own `/api/*` routes.

## Layout

```
src/app/api/config          network + agent health, polled by the UI
src/app/api/stations        the 249-station DMRC list; `?q=` hits the resolver
src/app/api/resolve         free text → exact station names
src/app/api/topup           POST: verify a transfer, credit the balance
src/app/api/balance         GET: balance, rides left, recent entries
src/app/api/ride            POST: debit the balance, then start a booking
src/app/api/ride/[jobId]    GET: job status · DELETE: cancel (releases the debit)
src/app/api/ride/[jobId]/qr streams the ticket QR through, key hidden

src/lib/ledger.ts           append-only rider balances
src/lib/ledgerStore.ts      where those rows live: Redis, or a file locally
src/lib/assets.ts           MON and USDC — prices, decimals, addresses
src/lib/payments.ts         onchain payment verification (traces internal calls)
src/lib/phases.ts           bot STEP names → the six phases riders see
src/components/             wallet bar, station picker, progress, ticket
```

## Notes

* The agent runs **one browser at a time** — the composer disables itself while
  another booking is in flight, and says so.
* Balances are an append-only ledger. Every credit and debit is a row, so any
  balance can be explained by the rows that produced it.
* **The ledger must be shared across instances.** With `UPSTASH_REDIS_REST_URL`
  and `UPSTASH_REDIS_REST_TOKEN` set, every instance reads the same rows and a
  per-address lock serialises read-modify-write. Without them it falls back to a
  local file, which is correct on exactly one long-lived server and badly wrong
  on serverless: balances flicker to zero as requests land on different
  instances. The server logs a loud warning in production when it falls back,
  and `/api/config` reports `sharedStore: false`.
* Amounts are wei-scale, so balance arithmetic stays in JS `BigInt` — summing
  them in a Redis Lua script would silently round, since Lua numbers are
  doubles.
* A top-up tx can be credited exactly once; the guard is a row in the ledger,
  so it survives a restart.
* A ride is debited a flat `NEXT_PUBLIC_RIDE_PRICE_MON`, not the actual rupee
  fare. If a booking fails or is cancelled, the debit is released in full.
* Station names in the widget are quirky (`Noida Sector-15` vs `Sector-34
  Noida`). The picker only ever submits exact names from `/api/stations`, and
  free text still goes through the agent's resolver.
