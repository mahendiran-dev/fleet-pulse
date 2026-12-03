# Fleet Pulse — Real-Time Operations Console

Fleet Pulse is an Angular 21 real-time operations console for monitoring 2,000 microservices at up to 2,000 metric events per second, paired with a Node.js/Express mock backend implementing the full API contract, failover port, and chaos switches.

---

## 1. Setup & Running Locally

### Prerequisites
- **Node.js:** v22+ (verified on Node `v24.23.0`, npm `11.21.3`)
- **Docker & Docker Compose** (optional, for containerized startup)

### Repository Layout
- `frontend/` — Angular 21 application (run all `ng` / `npm` frontend commands here)
- `backend/` — Node.js + Express + `ws` mock API server
- `.github/workflows/ci.yml` — GitHub Actions CI running backend build, frontend lint, tests, and production build
- `docker-compose.yml` — Starts both `backend` (`4000`, `4001`) and `frontend` (`4200:80`)

### Ports & Test Credentials
- **Frontend:** `http://localhost:4200`
- **Mock Backend (Primary):** `http://localhost:4000` (`ws://localhost:4000/stream`)
- **Mock Backend (Secondary / Failover without HTTP chaos):** `http://localhost:4001`
- **Test Users** (password `pulse123` for both):
  - `operator@pulse.dev` (`role: operator` — full access including `/rules`)
  - `viewer@pulse.dev` (`role: viewer` — read-only; `/rules` redirects to `/fleet` with a warning banner)

### Run Mock Backend
```bash
cd backend
npm install
npm run dev   # starts watch server on :4000 and :4001
```
Production build/start:
```bash
cd backend
npm run build
npm start
```

### Run Frontend
```bash
cd frontend
npm ci
npm start     # serves Angular dev server on http://localhost:4200
```

### Run Tests, Lint, Formatting, and Production Build
```bash
cd frontend
npm test -- --watch=false
npx ng lint
npx prettier --check "src/**/*.{ts,html,scss}"
npm run build
```

### Run with Docker Compose
From the repository root:
```bash
docker compose up --build
```

### Chaos Switches
Global chaos switches can be inspected, updated, or reset at any time without auth:
```bash
curl http://localhost:4000/chaos

curl -X POST http://localhost:4000/chaos -H "Content-Type: application/json" -d '{"ws":"down"}'
curl -X POST http://localhost:4000/chaos -H "Content-Type: application/json" -d '{"ws":"down","sse":"down"}'
curl -X POST http://localhost:4000/chaos -H "Content-Type: application/json" -d '{"ws":"silent"}'
curl -X POST http://localhost:4000/chaos -H "Content-Type: application/json" -d '{"ws":"drop:20"}'
curl -X POST http://localhost:4000/chaos -H "Content-Type: application/json" -d '{"chaos":"shuffle,dupe"}'
curl -X POST http://localhost:4000/chaos -H "Content-Type: application/json" -d '{"chaos":"garbage:5"}'
curl -X POST http://localhost:4000/chaos -H "Content-Type: application/json" -d '{"token_ttl":5}'
curl -X POST http://localhost:4000/chaos -H "Content-Type: application/json" -d '{"http":"500:50"}'
curl -X POST http://localhost:4000/chaos -H "Content-Type: application/json" -d '{"http":"429"}'
curl -X POST http://localhost:4000/chaos -H "Content-Type: application/json" -d '{"rate":2000}'

curl -X DELETE http://localhost:4000/chaos
```
Per-connection query overrides are also supported on `/stream` and `/stream/sse` (e.g., `?rate=2000`, `?ws=silent`, `?chaos=shuffle,dupe`).

---

## 2. Architecture & Stream Pipeline

### Frontend Directory Layout
```text
frontend/src/app/
├── core/
│   ├── auth/         # AuthStore (in-memory tokens, single-flight refresh, BroadcastChannel logout sync), authInterceptor, authGuard, operatorGuard
│   ├── config/       # APP_CONFIG (timeouts, retry caps, circuit breaker, telemetry caps, stream thresholds, chart caps)
│   ├── http/         # httpResilienceInterceptor, CircuitBreakerService (:4000 -> :4001), TelemetryErrorHandler, ApiError parsing
│   ├── models/       # Strict TypeScript interfaces for auth, metrics, rules, connection health
│   ├── stream/       # Transports (WS, SSE, Polling), StreamManagerService, StreamIntegrityService, FleetStore, IncidentStore, OfflineCacheService
│   └── utils/        # LTTB downsampling, exponential backoff + jitter, idempotency keys, URL state, rule evaluator
├── features/
│   ├── login/          # Clean card login form + offline cold-start cache preview
│   ├── fleet/          # CDK virtual-scroll fleet table (< 60 DOM <tr>), status KPI chips, URL-synced search/filter/sort, status flash, zero-result empty state, Incidents & Stream Integrity
│   ├── service-detail/ # 5m/15m/60m REST history + live SVG line charts (lazy chunk)
│   ├── rules/          # Reactive FormArray rule builder, inline validation errors, local draft restore, MatDialog unsaved guard (lazy chunk)
│   ├── settings/       # Template-driven operator preferences form with inline validation errors (lazy chunk)
│   └── not-found/      # 404 Not Found page with Go to Home navigation (lazy chunk)
└── shared/
    ├── components/     # ShellComponent (lazy chunk, My Profile card + theme toggle), ConfirmDialogComponent, ConnectionBadgeComponent, IncidentPanelComponent, OpsAssistantComponent (floating AI launcher + SSE card), ErrorPanelComponent
    ├── directives/     # FlashOnChangeDirective
    ├── pipes/          # RelativeSecondsPipe
    └── services/       # NotificationService + SnackbarToastComponent (top-right 4-color snackbars with X close & 5s auto-dismiss)
```

### Stream Pipeline (Socket to Screen)
```text
  [ WebSocketTransport ] ──┐
  [ SseTransport       ] ──┼──> [ StreamManagerService ]
  [ PollingTransport   ] ──┘      │  (failover, 30s climb-back, 5s heartbeat, online/offline, token refresh)
                                  ▼
                      [ StreamIntegrityService ]
                        1. JSON parse + schema validation (counts malformed frames)
                        2. Dedup by global offset & per-service seq
                        3. 1s reorder buffer (applies delayed out-of-order events)
                        4. Gap detection -> /metrics/replay?since=<offset>
                           └─ HTTP 410 -> /metrics/snapshot full reload
                        5. Polling snapshot diffing (commits updated seq without false dupes)
                                  │
                    ┌─────────────┴─────────────┐
                    ▼                           ▼
            [ FleetStore ]              [ IncidentStore ]       [ ServiceDetailComponent ]
     (100ms batch flush -> Signals)    (duration & dedup)     (switchMap cancel + LTTB <=300 pts)
```

---

## 3. Resilience Decisions (R1–R4) & Implemented Extras

- **R1 — Transport Fallback & Heartbeat (`StreamManagerService` + `STREAM_TRANSPORTS`):**
  - *Built:* Multi-provider `STREAM_TRANSPORTS` ordered by priority (`WebSocket -> SSE -> Polling`). Falls back after 3 consecutive failures or a 5 s connect timeout; climbs back every 30 s to the highest available transport (`Polling -> SSE -> WebSocket`). Exponential backoff with ±25% jitter capped at 30 s avoids thundering herds. Two missed 5 s pings (~10 s) mark the socket dead and trigger reconnect; `online`/`offline` listeners pause reconnects offline and reconnect immediately online. Proactive token expiry check + `4401` handling refreshes tokens before opening WS/SSE.
  - *Production alternative:* Run stream ingestion in a SharedWorker so all browser tabs share one connection and background-tab timer throttling does not affect heartbeats.
- **R2 — Stream Data Integrity (`StreamIntegrityService`):**
  - *Built:* Validates every incoming frame (bad JSON or missing fields increment `malformedEvents`), drops duplicate offsets and stale per-service `seq`, buffers out-of-order events for up to 1 s (`reorderWindowMs`), and requests `/metrics/replay?since=<offset>` on persistent gaps (falling back to `/metrics/snapshot` on `410`). Polling snapshots advance `lastOffset` and emit only services whose `seq` incremented so polling does not inflate `duplicatesDropped`.
  - *Production alternative:* Move parsing/ordering off the main thread into a Web Worker for rates beyond 2,000 events/s.
- **R3 — HTTP Resilience & Circuit Breaker (`httpResilienceInterceptor` + `CircuitBreakerService` + `authInterceptor`):**
  - *Built:* Retries only `GET` requests (and `POST` requests with `Idempotency-Key`, such as rule creation) on network errors (`0`), `429` (honoring `Retry-After`), `502`, `503`, and `504` up to 3 attempts, with a 10 s timeout on every request. Other `4xx` errors never retry. `CircuitBreakerService` opens after 5 primary failures in 30 s: for 20 s, `GET` reads fail over to `:4001` (which serves the same store without HTTP chaos) while mutations fail fast (`503`), then a single half-open trial request probes `:4000`. `authInterceptor` shares one `inflightRefresh$` (`shareReplay(1)`) across parallel `401 token_expired` failures and replays all requests cleanly; failed refresh logs out via `sessionEnded$` across tabs (`BroadcastChannel`).
  - *Production alternative:* Add persistent offline mutation queuing with explicit conflict resolution.
- **R4 — UI Error Isolation, Offline Cache & Telemetry (`TelemetryErrorHandler` + `OfflineCacheService`):**
  - *Built:* `ServiceDetailComponent` and `FleetComponent` isolate panel errors in `ErrorPanelComponent` with Retry; `ConnectionBadgeComponent` announces transport/stale/failover states via `role="status"` and `aria-live="polite"`; data > 10 s old is visibly marked stale. `OfflineCacheService` caches the latest non-credential snapshot and rules so offline cold starts display cached data with its saved age. `TelemetryErrorHandler` reports unhandled errors to `POST /telemetry` with signature deduplication, `/telemetry` self-exclusion, and a per-minute cap (`5/min`).
  - *Stretch UI features included:* **Ask Ops** SSE markdown assistant (`OpsAssistantComponent`, with Stop support), **5m / 15m / 60m** selector on `/services/:id`, and **Rule Draft Restore** (`localStorage` draft recovery + Discard option).

---

## 4. Performance & Data Reduction

### Strategies Implemented
- **Virtual Scrolling:** `FleetComponent` uses `@angular/cdk/scrolling` (`cdk-virtual-scroll-viewport`, `itemSize="44"`, `68vh` viewport height) with `trackById` and exposes a live `DOM <tr>` counter.
- **UI Batch Flushing:** `FleetStore` coalesces incoming stream events in a `Map<string, MetricEvent>` and flushes to the `rows` signal every `100 ms` (`uiFlushIntervalMs`).
- **Chart Downsampling (LTTB):** `downsampleSeries()` in `core/utils/downsample.utils.ts` uses **Largest-Triangle-Three-Buckets (LTTB)** to reduce 5m/15m/60m history + live points to at most **300 points** per chart while preserving peaks and valleys.
- **Route-Level Code Splitting:** `login`, `fleet`, `service-detail`, `rules`, `settings`, and `unsaved-changes-guard` (`MatDialog`) are all lazy-loaded.

### Measurements Observed
- **Initial Bundle (`ng build`):** `330.84 kB` raw / **`91.49 kB` estimated transfer (gzipped)** (well under `350 kB` gzipped), with `shell`, `fleet`, `service-detail`, `rules`, `settings`, `login`, `not-found`, and `unsaved-changes-guard` (`MatDialog`) in lazy chunks.
- **DOM `<tr>` Count:** Observed live in the Fleet UI (`DOM <tr>: 14` to `18` across 2,000 services — well under `60`).
- **Automated Backend Failure Drills (verified via Node against `:4100`/`:4101`):** Confirmed viewer `403` on `POST /rules`, `Idempotency-Key` deduplication (`201`), `POST /telemetry` (`202`), `/assistant/stream` SSE tokens + `done`, `ws=down` (`503`), `sse=down` (`503`), `ws=silent` (0 frames), `ws=drop` + `/metrics/replay`, `chaos=garbage` (both invalid JSON and missing fields), `token_ttl=2` expiry (`401 token_expired`), and `http=500:100` primary failure vs `:4001` failover `200`.
- **Chrome DevTools 4× CPU Throttle & 30-Minute Heap Profiling:** *Methodology:* Open `/fleet` with `?rate=2000` (or `POST /chaos {"rate":2000}`), enable **4× CPU slowdown** in Chrome DevTools Performance panel, record a 15 s burst while typing in search and toggling sort, inspect FPS (`> 50 fps`) and Long Tasks (`< 50 ms`), and compare Heap Snapshots at minute 5 and minute 30. *(Not executed in this headless CLI environment — run manually in Chrome DevTools.)*

---

## 5. Mock Backend Details

Implemented in `backend/` with **Node.js + Express + `ws` (`TypeScript`)**:
- Serves 2,000 services (`svc-0001` to `svc-2000`), monotonic `offset`, per-service `seq`, 6-minute replay log (`410 replay_too_old` beyond window), 5 s `ping` heartbeat, refresh-token rotation, `Idempotency-Key` deduplication on `POST /rules`, `/telemetry`, `/assistant/stream`, and dual listeners (`:4000` with HTTP chaos, `:4001` failover without HTTP chaos).
- **Contract additions / adjustments:**
  - `POST /chaos` additionally accepts `"ws": "drop:<pct>"`, boolean/numeric `http429`/`http500Pct`/`httpSlowMs`, and `"http": "reset"` / `"chaos": "reset"`.
  - Per-connection `?rate=<n>` query overrides are supported alongside global `rate`.
  - Rule conditions preserve the optional `warningThreshold` field.

---

## 6. Trade-offs & Skipped Items

- **Custom SVG line charts** (`ServiceChartComponent`) were chosen over heavier charting libraries to keep the bundle small (~110 kB gzipped initial) and render updates deterministically at high event rates.
- **Cross-tab shared stream worker:** Multi-tab logout sync via `BroadcastChannel` is implemented; sharing a single WebSocket across tabs via `SharedWorker` was skipped in favor of per-tab `StreamManagerService` connections.
- **Docker Compose & browser DevTools 4× CPU / 30-minute profiling:** Docker CLI and Git were not installed in the agent environment, so `docker compose up --build` and live browser DevTools recordings should be executed on your host machine.

---

## 7. AI Usage

AI assistance (Antigravity / Gemini) was used to audit the initial codebase, fix resilience/pipeline bugs, implement stretch features (circuit breaker failover, telemetry error handler, floating Ask Ops AI assistant, offline cold-start cache, rule draft restore, 5/15/60m time range, multi-tab logout sync, 404 route, confirmation dialogs, 4-color snackbars, Dark/Light/System theming, CI workflow), configure ESLint & Prettier, author the 22 Vitest suites (58 tests), run live backend drill checks, and write this README.
