# PingSpan

**PingSpan** is a real-time distributed uptime and latency observability platform built with **Go**, **PostgreSQL**, **WebSockets**, and **React + TypeScript**. It continuously monitors **HTTP**, **TCP**, and **DNS** endpoints concurrently, computes rolling availability and latency percentiles (`avg`, `min`, `max`, `p95`), detects outages with anti-false-positive protection, and streams live updates to a dark DevOps dashboard.

![PingSpan Dashboard](docs/dashboard.png)

## Tech Stack

- **Backend:** Go (standard `net/http` 1.22+ router, goroutines, channels, `context`), [`pgx/v5`](https://github.com/jackc/pgx), [`gorilla/websocket`](https://github.com/gorilla/websocket)
- **Database & Infra:** PostgreSQL 16 (`postgres:16-alpine`), Docker Compose
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Recharts, Lucide Icons

## Key Features

- **Multi-Protocol Probers (`HTTP` / `TCP` / `DNS`):** Measures monotonic response latency (`time.Since`) with strict per-probe `context.WithTimeout` cancellation.
- **Dynamic Concurrent Scheduler:** Runs one independent goroutine per active monitor using `time.NewTicker` and a mutex-guarded `map[int]context.CancelFunc`. Monitors can be created, edited, paused, resumed, or deleted live via the API without restarting the server.
- **Real-Time WebSocket Streaming:** Broadcasts every check result in JSON to all connected clients via `/ws`, with automatic exponential-backoff reconnection on the frontend.
- **Observability Metrics & Time-Series Charts:** Calculates uptime percentages and latency percentiles (`avg`, `p95`, `min`, `max`) directly in PostgreSQL (`PERCENTILE_CONT(0.95)`) across `1h`, `24h`, and `7d` ranges.
- **Anti-False-Positive Incident Detection:** Requires **2 consecutive failures** before opening an incident in PostgreSQL, avoiding alert noise from single transient blips, and automatically resolves open incidents as soon as the monitor recovers (`UP`).
- **Graceful Shutdown:** Handles `Ctrl + C` (`os.Interrupt`) cleanly by shutting down the HTTP server, stopping all scheduler goroutines, closing WebSocket connections, and draining the PostgreSQL connection pool.

## Architecture

```text
                        ┌──────────────────────────────────────────────┐
                        │               Go Backend (:8080)             │
                        │                                              │
  HTTP / TCP / DNS ◄────┼── Dynamic Scheduler (1 goroutine / monitor)  │
      Targets           │          │                                   │
                        │          ▼ (CheckEvent channel)              │
                        │   PostgreSQL Repo & Incident Engine ──► PostgreSQL (:5433)
                        │          │                                   │
                        │          ▼ (Broadcast JSON)                  │
                        │   REST API (/api/*) + WebSocket Hub (/ws)    │
                        └──────────────────────┬───────────────────────┘
                                               │ REST + Live WS
                                               ▼
                        ┌──────────────────────────────────────────────┐
                        │     React + TypeScript Dashboard (:5173)     │
                        │   KPIs · Recharts Latency · Incident Feed    │
                        └──────────────────────────────────────────────┘
```

### API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Backend health check |
| `GET` | `/api/monitors` | List all monitors with latest latency, check time, and 24h uptime |
| `POST` | `/api/monitors` | Create a monitor and start it immediately in the scheduler |
| `PUT` | `/api/monitors/{id}` | Update monitor config or pause/resume it dynamically |
| `DELETE` | `/api/monitors/{id}` | Delete a monitor and stop its goroutine |
| `GET` | `/api/monitors/{id}/checks?range=1h\|24h\|7d` | Chronological check history for latency charts |
| `GET` | `/api/monitors/{id}/stats?range=1h\|24h\|7d` | Uptime %, avg, p95, min, max latency, and total checks |
| `GET` | `/api/incidents` | Recent opened and resolved incidents |
| `GET` | `/ws` | Live WebSocket stream of `check_result` events |

## Getting Started (Local Development)

### Prerequisites

- **Docker** & **Docker Compose**
- **Go 1.22+**
- **Node.js 20+** & **npm**

### 1. Configure Environment Variables

Copy the example environment file (defaults to PostgreSQL on host port `5433` and backend on port `8080`):

```bash
cp .env.example .env
```

### 2. Start PostgreSQL with Docker

From the repository root (`PingSpan/`):

```bash
docker compose up -d
```

PostgreSQL will be available at `localhost:5433` with a persistent `pgdata` volume and `pg_isready` health check.

### 3. Run the Go Backend

```bash
cd backend
go run ./cmd/server
```

On startup, the backend automatically runs SQL migrations (`monitors`, `check_results`, `incidents`), seeds 3 default monitors (`Google`, `Cloudflare DNS`, `ULima`) if the database is empty, starts the concurrent scheduler, and serves the REST API + WebSocket hub on `http://localhost:8080`.

### 4. Run the React Frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser to view the live dashboard.

## Running Tests

Run the Go unit test suite from `backend/`:

```bash
cd backend
go test -v ./...
```
