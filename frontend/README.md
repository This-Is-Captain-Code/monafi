# monafi — web

Deposit crypto, get a Delhi Metro QR ticket. An onchain balance, an agent, and a
card — no bank account in between.

## Flow

```
rider's wallet ──MON on Monad──▶ treasury address
                                      │
                                      ▼
                          Next.js route verifies the tx
                          (confirmed · to treasury · covers the ride · unused)
                                      │
                                      ▼
                          POST /metro/book  ──▶ agent API ──▶ headless browser
                                      │
                          poll /metro/jobs/{id} every 1.5s
                                      │
                                      ▼
                              DMRC QR in the rider's hands
```

The rider signs exactly one transaction. Everything after it is the agent's job:
it drives the metro checkout with its own card and hands back the ticket QR,
which is transferable and scans at the gate from any device.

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
| `NEXT_PUBLIC_TREASURY_ADDRESS` | where riders send MON — **required** |
| `NEXT_PUBLIC_RIDE_PRICE_MON` | flat price of one ride, in MON |

The bearer token is read only inside route handlers (`src/lib/backend.ts` is
`server-only`). The browser never sees it and never talks to the agent API
directly — every call goes through this app's own `/api/*` routes.

## Layout

```
src/app/api/config          network + agent health, polled by the UI
src/app/api/stations        the 249-station DMRC list; `?q=` hits the resolver
src/app/api/resolve         free text → exact station names
src/app/api/ride            POST: verify payment, then start a booking
src/app/api/ride/[jobId]    GET: job status · DELETE: cancel
src/app/api/ride/[jobId]/qr streams the ticket QR through, key hidden

src/lib/payments.ts         onchain payment verification + replay guard
src/lib/phases.ts           bot STEP names → the six phases riders see
src/components/             wallet bar, station picker, progress, ticket
```

## Notes

* The agent runs **one browser at a time** — the composer disables itself while
  another booking is in flight, and says so.
* A payment can buy exactly one ticket: spent tx hashes are tracked in process
  memory, so a restart clears that ledger. Back it with a real store before this
  handles anyone else's money.
* Station names in the widget are quirky (`Noida Sector-15` vs `Sector-34
  Noida`). The picker only ever submits exact names from `/api/stations`, and
  free text still goes through the agent's resolver.
