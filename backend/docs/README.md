# monad-api

HTTP gateway for **https://monad.opengotchi.pet** — the API surface for the
`hermes2` agent and the ixigo Delhi Metro QR-ticket bot (`/opt/metro-bot`).

```
client ──HTTPS──▶ nginx (monad.opengotchi.pet, only /api/ proxied)
                     └──▶ uvicorn  127.0.0.1:8700   (monad-api.service, user hermes2)
                              └──▶ subprocess: /opt/metro-bot/venv/bin/python book.py | login.py
                                        └──▶ headless Chromium (Playwright) ──▶ ixigo.com
```

* Base URL: `https://monad.opengotchi.pet/api/v1`
* Everything except `GET /healthz` requires `Authorization: Bearer <MONAD_API_KEY>`
  (key lives in `/etc/monad-api/monad-api.env`).
* JSON in, JSON out. Errors use FastAPI's shape: `{"detail": ...}` where `detail`
  is either a string or an object with an `error` code.
* **One browser job at a time.** Booking/login are asynchronous: you get a
  `job_id` back with HTTP 202 and poll `GET /metro/jobs/{job_id}`.
* CORS preflights are answered by nginx for `*.opengotchi.pet` and `localhost`.

---

## Endpoints

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/healthz` | no | liveness + dependency checks |
| GET | `/metro/stations` | yes | list all stations, or `?q=` to fuzzy-resolve one |
| GET | `/metro/stations/resolve?from=&to=` | yes | resolve an origin/destination pair |
| POST | `/metro/book` | yes | start a booking job (202) |
| GET | `/metro/jobs` | yes | list jobs (newest first) + which one is running |
| GET | `/metro/jobs/{id}` | yes | job status, ticket, UPI QR, log tail |
| GET | `/metro/jobs/{id}/files/{name}` | yes | download an artifact (PNG/TXT/LOG/JSON) |
| POST | `/metro/jobs/{id}/otp` | yes | submit the card 3-D Secure OTP for a booking |
| DELETE | `/metro/jobs/{id}` | yes | cancel the running job |
| GET | `/metro/login` | yes | ixigo session status |
| POST | `/metro/login` | yes | start an ixigo mobile-number login job (202) |
| POST | `/metro/login/otp` | yes | submit the SMS OTP for the running login job |

All examples below assume:

```bash
export MONAD="https://monad.opengotchi.pet/api/v1"
export KEY="monad_…"            # from /etc/monad-api/monad-api.env
alias mcurl='curl -sS -H "Authorization: Bearer $KEY" -H "Content-Type: application/json"'
```

---

### `GET /healthz` — public

```bash
curl -s $MONAD/healthz
```

```json
{
  "status": "ok",
  "service": "monad-api",
  "version": "0.2.0",
  "time": "2026-08-29T07:31:02+00:00",
  "uptime_s": 1,
  "busy": null,
  "checks": {
    "metro_bot_installed": true,
    "chromium_present": true,
    "ixigo_session_readable": true,
    "jobs_dir_writable": true,
    "hermes2_configured": true,
    "api_key_configured": true
  }
}
```

`busy` is `null` or `{"id": "<job_id>"}` while a browser job runs.
`ixigo_session_readable: false` means bookings will be refused with `login_required`
(see *Permissions* below).

---

### `GET /metro/stations`

Without a query: the full Delhi Metro station list the ixigo widget knows
(249 stations — DMRC + Rapid Metro; **no** Airport Express, **no** Noida Aqua line).

```bash
mcurl "$MONAD/metro/stations"
```

```json
{
  "city": "Delhi Metro",
  "count": 249,
  "stations": [
    {"id": 1, "name": "Adarsh Nagar", "line": "Yellow Line", "lines": ["Yellow"], "is_interchange": false},
    {"id": 2, "name": "AIIMS", "line": "Yellow Line", "lines": ["Yellow"], "is_interchange": false}
  ]
}
```

With `?q=` the fuzzy resolver maps free text to the **exact** widget name.
Aliases (`cp`, `huda city centre`, `airport`, `ndls`, …), typos and reordering are handled;
numbers must match exactly (`sector 15` never resolves to `Sector-16`).

```bash
mcurl "$MONAD/metro/stations?q=noida%20sec%2015"
```

```json
{
  "query": "noida sec 15",
  "resolved": {
    "ok": true, "name": "Noida Sector-15", "score": 100, "line": "Blue Line",
    "lines": ["Blue"], "is_interchange": false, "method": "exact", "candidates": []
  }
}
```

When it cannot decide it says so instead of guessing:

```json
{"query": "sector", "resolved": {"ok": false, "reason": "ambiguous",
  "candidates": [{"name": "Sector-28 Faridabad", "line": "Violet Line", "score": 90}, "…"]}}
```

`reason` is one of `empty`, `ambiguous`, `no_match`.

---

### `GET /metro/stations/resolve?from=…&to=…`

Resolves both ends at once — call this to preview what `/metro/book` will do.

```bash
mcurl "$MONAD/metro/stations/resolve?from=cp&to=huda%20city%20centre"
```

```json
{
  "ok": true,
  "from": {"ok": true, "name": "Rajiv Chowk", "score": 100, "line": "Interchange: Yellow and Blue Line", "method": "alias", "…": "…"},
  "to":   {"ok": true, "name": "Millennium City Centre - Gurugram", "score": 100, "line": "Yellow Line", "method": "alias", "…": "…"}
}
```

`ok: false` with `reason: "same_station"` when both resolve to the same place.

---

### `POST /metro/book` → **202 Accepted**

Starts a booking job. Stations are resolved first (fails fast with 422), then the
bot opens the ixigo widget with the saved session, selects Delhi Metro, both
stations and passenger count, and proceeds to the payment page.

Request body:

| field | type | default | notes |
|---|---|---|---|
| `from` | string | required | free text, resolved like `?q=` |
| `to` | string | required | free text |
| `passengers` | int 1–6 | `1` | |
| `pay` | `"upi"` \| `"card"` | `"upi"` | see payment modes |
| `dry_run` | bool | `false` | stop on the payment page, pay nothing |

```bash
mcurl -X POST "$MONAD/metro/book" \
  -d '{"from":"noida sector 15","to":"botanical garden","passengers":1,"pay":"upi"}'
```

```json
{
  "job_id": "20260829_073500_9f2c",
  "status": "starting",
  "from": "Noida Sector-15",
  "to": "Botanical Garden",
  "passengers": 1,
  "pay": "upi",
  "dry_run": false,
  "poll": "/api/v1/metro/jobs/20260829_073500_9f2c"
}
```

Errors:

| HTTP | `detail.error` | meaning |
|---|---|---|
| 422 | `station_resolution` | `detail.resolution` explains which side failed / is ambiguous |
| 409 | `login_required` | no readable ixigo session — run the login flow |
| 409 | `busy` | another job is running (`detail.running_job`) |

#### Payment modes

**`upi` (proven end-to-end).** The bot clicks *Generate QR* on ixigo's payment
page and the job exposes the decoded UPI intent plus the QR image. Someone must
pay it with any UPI app **within ~9.5 minutes** (ixigo's page timer is 10 min);
the job then waits for *Payment Successful* and reads the ticket.

**`card` (implemented, not yet exercised).** Reads `CARD_NUMBER`, `CARD_EXPIRY`,
`CARD_CVV` from `/opt/metro-bot/state/card.env`, fills the card form, clicks
*Securely Pay*. If the bank shows a 3-D Secure OTP modal the job goes to
`waiting_otp` and you submit the code via `POST /metro/jobs/{id}/otp`
(8-minute window). A card that needs no OTP goes straight to the ticket.

---

### `GET /metro/jobs`

```bash
mcurl "$MONAD/metro/jobs?limit=20"
```

```json
{
  "busy": {"id": "20260829_073500_9f2c"},
  "jobs": [
    {"id": "20260829_073500_9f2c", "kind": "book", "status": "running", "error": null,
     "from": "Noida Sector-15", "to": "Botanical Garden",
     "started_at": "2026-08-29T07:35:00+00:00", "finished_at": null}
  ]
}
```

---

### `GET /metro/jobs/{id}` — poll this

Add `?include_qr=true` to inline the ticket QR as base64 PNG (`ticket.qr_png_base64`).

Booking job, finished:

```json
{
  "id": "20260829_073500_9f2c",
  "kind": "book",
  "request": {"from": "noida sector 15", "to": "botanical garden", "passengers": 1, "pay": "upi", "dry_run": false},
  "started_at": "2026-08-29T07:35:00+00:00",
  "finished_at": "2026-08-29T07:37:12+00:00",
  "exit_code": 0,
  "status": "done",
  "error": null,
  "from": "Noida Sector-15",
  "to": "Botanical Garden",
  "passengers": 1,
  "fare": {"pay": "14", "original": "21"},
  "amount_to_pay": "14",
  "resolution": null,
  "steps": ["resolved", "widget_loaded", "city_delhi", "stations_set", "fare_seen",
            "payment_page", "upi_qr_requested", "UPI_QR_READY", "payment_success", "ticket_page"],
  "upi": {
    "payload": "upi://pay?pa=IXIGOMETROPGONLINE@ybl&pn=Metro&am=14.00&tr=…",
    "qr_png":  "/api/v1/metro/jobs/20260829_073500_9f2c/files/upi_qr.png",
    "qr_text": "/api/v1/metro/jobs/20260829_073500_9f2c/files/upi_qr.txt"
  },
  "ticket": {
    "dmrc_ticket_id": "2525641371088551793",
    "fare": "21",
    "tickets": 1,
    "validity": "Valid until the end of metro service today",
    "from": "Noida Sector-15",
    "to": "Botanical Garden",
    "ticket_url": "https://www.ixigo.com/book-metro-ticket/trip-detail/IXIMETRO…",
    "booked_at": "2026-08-29T07:37:10+0000",
    "qr_payload": "BAkAAgEOdj+Jp3Ba…/JM=",
    "qr_format": "QR Code",
    "qr_png": "/api/v1/metro/jobs/20260829_073500_9f2c/files/qr.png"
  },
  "log_tail": ["STEP payment_success", "STEP ticket_page {\"url\": \"…\"}", "DONE {…}"],
  "files": ["02_widget_loaded.png", "…", "qr.png", "result.json", "stdout.log", "ticket_full.png", "upi_qr.png", "upi_qr.txt"]
}
```

`ticket.qr_payload` is the raw DMRC QR content (72 bytes, base64 here);
re-encoding it as a byte-mode QR reproduces the gate-scannable code exactly.

#### `status` values

| kind | status | meaning |
|---|---|---|
| both | `starting` | process launched, no output yet |
| both | `running` | browser working through the flow |
| book | `waiting_otp` | card 3DS OTP modal shown → `POST /metro/jobs/{id}/otp` |
| login | `waiting_otp` | ixigo sent the SMS code → `POST /metro/login/otp` |
| book | `dry_run_ok` | reached the payment page with `dry_run: true`, nothing paid |
| both | `done` | booking: ticket read; login: session saved |
| both | `failed` | see `error` and `log_tail` |

#### `error` codes (status `failed`)

`station_resolution`, `login_required` (session expired mid-run), `stations not reflected in widget`,
`payment page not recognised`, `UPI QR element not found`, `upi_payment_timeout`,
`payment failed/expired`, `otp_timeout`, `neither OTP modal nor success after Securely Pay`,
`payment result unknown`, `ticket page not reached`; login: `otp_timeout`,
`otp_input_not_found`, `login_not_verified`. A killed job (`DELETE`) ends with
`exit_code` −15 and `status: failed`.

---

### `GET /metro/jobs/{id}/files/{name}`

Raw artifact download. `name` is one of the entries in the job's `files` list —
step screenshots (`NN_step.png`), `qr.png` (ticket QR), `upi_qr.png` / `upi_qr.txt`
(UPI QR as PNG / Unicode block art), `ticket_full.png`, `result.json`, `stdout.log`.

```bash
mcurl "$MONAD/metro/jobs/20260829_073500_9f2c/files/qr.png" -o ticket_qr.png
```

---

### `POST /metro/jobs/{id}/otp`

Only valid while a **card** booking is in `waiting_otp`.

```bash
mcurl -X POST "$MONAD/metro/jobs/20260829_073500_9f2c/otp" -d '{"otp":"482913"}'
```

```json
{"job_id": "20260829_073500_9f2c", "otp_submitted": true, "poll": "/api/v1/metro/jobs/20260829_073500_9f2c"}
```

409 `not_waiting_for_otp` (with the current `status`) otherwise; 422 if `otp` is not 4–8 digits.

---

### `DELETE /metro/jobs/{id}`

Kills the running job's process group (Chromium included). 409 `not_running` if it
already finished.

```bash
mcurl -X DELETE "$MONAD/metro/jobs/20260829_073500_9f2c"
# {"job_id": "20260829_073500_9f2c", "cancelled": true}
```

---

### `GET /metro/login`

```bash
mcurl "$MONAD/metro/login"
```

```json
{
  "logged_in": true,
  "state_file": "/opt/metro-bot/state/ixigo_state.json",
  "readable": true,
  "saved_at": "2026-08-29T06:56:11Z",
  "long_token_expires": "2027-10-03T05:41:00Z"
}
```

`login_job` appears while a login is in progress. `readable: false` means the
service cannot read the session file (permissions) — bookings are refused.

### `POST /metro/login` → **202**

Starts a login job: opens ixigo, enters the mobile number, requests the SMS OTP.
Only the mobile's first/last two digits are stored in the job record.

```bash
mcurl -X POST "$MONAD/metro/login" -d '{"mobile":"9852655772"}'
```

```json
{"job_id": "20260829_074000_1b7e", "status": "starting",
 "poll": "/api/v1/metro/jobs/20260829_074000_1b7e",
 "next": "wait for status=waiting_otp, then POST /api/v1/metro/login/otp"}
```

### `POST /metro/login/otp`

Submit the SMS code while the login job is `waiting_otp` (8-minute window).
The job verifies the login and saves the session; it ends `done` (or
`login_not_verified`).

```bash
mcurl -X POST "$MONAD/metro/login/otp" -d '{"otp":"123456"}'
```

409 `no_login_in_progress` / `not_waiting_for_otp` otherwise.

---

## Typical flow (UPI)

```bash
# 1. confirm the session
mcurl "$MONAD/metro/login" | jq .logged_in          # true

# 2. book
JOB=$(mcurl -X POST "$MONAD/metro/book" -d '{"from":"cp","to":"hauz khas"}' | jq -r .job_id)

# 3. poll until upi.payload appears (~40 s), show the QR / intent to the payer
mcurl "$MONAD/metro/jobs/$JOB" | jq '{status, upi}'

# 4. keep polling; after payment the ticket appears (status=done)
mcurl "$MONAD/metro/jobs/$JOB?include_qr=true" | jq .ticket
```

---

## Operations

| item | where |
|---|---|
| code | `/opt/monad-api/app/` — `main.py` (app + healthz), `metro.py` (routes), `jobs.py` (subprocess runner), `auth.py` (bearer) |
| venv | `/opt/monad-api/venv` (built with `uv`; system Python has no `ensurepip`) — fastapi, uvicorn, rapidfuzz |
| service | `monad-api.service` — User `hermes2`, `127.0.0.1:8700`, `MemoryMax=1000M` (one headless Chromium fits), `ProtectSystem=strict`, writable: `/opt/monad-api/var`, `/opt/metro-bot/state`, `/opt/metro-bot/shots` |
| env | `/etc/monad-api/monad-api.env` (640 root:hermes2): `MONAD_API_KEY`, `METRO_BOT_DIR`, `HERMES2_HOME`, `PLAYWRIGHT_BROWSERS_PATH` |
| jobs | `/opt/monad-api/var/jobs/<job_id>/` — `meta.json`, `stdout.log`, `result.json`, screenshots, QR files |
| nginx | `/etc/nginx/sites-available/monad-opengotchi` — `/api/` → 8700, everything else 404 |
| TLS | Let's Encrypt via certbot (auto-renew) |
| logs | `journalctl -u monad-api -f` |

```bash
sudo systemctl restart monad-api      # after editing app/
sudo journalctl -u monad-api -n 100
```

### Permissions (ixigo session)

The bot's session file `/opt/metro-bot/state/ixigo_state.json` is created by the
`ubuntu` user with mode 600. The service runs as `hermes2`, so it must be made
group-readable once:

```bash
sudo chgrp -R hermes2 /opt/metro-bot/state /opt/metro-bot/shots
sudo chmod 2770 /opt/metro-bot/state /opt/metro-bot/shots
sudo chmod 660 /opt/metro-bot/state/ixigo_state.json
```

and `save_state()` in `/opt/metro-bot/common.py` should write mode `0o660`
instead of `0o600` so a login performed through the API keeps the file readable
by both users. Until this is done `healthz.checks.ixigo_session_readable` is
`false` and `POST /metro/book` returns 409 `login_required`.

### Limits & caveats

* One browser job at a time; the box has 1.9 GB RAM.
* UPI payment must complete within ixigo's 10-minute page timer.
* Card mode is untested against a real card; the 3DS OTP path is best-effort.
* ixigo geo-defaults the widget to Mumbai from this server — the bot switches to Delhi on every run.
* Station names in the widget are quirky (`Noida Sector-15` vs `Sector-34 Noida`); always go through the resolver.
* Job directories are never pruned automatically; screenshots are ~100 KB each.
