# Incubyte Event Ticket Booking System

A full-stack event discovery, ticket reservation, and inventory administration platform engineered with a layered modular monolith backend, transactional PostgreSQL concurrency controls, and a React + TypeScript frontend.

---

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [Engineering Guarantees & Design Decisions](#engineering-guarantees--design-decisions)
- [Tech Stack](#tech-stack)
- [Repository Structure](#repository-structure)
- [Local Development Setup](#local-development-setup)
- [Environment Configuration](#environment-configuration)
- [Database Migrations, Seeding & Reset](#database-migrations-seeding--reset)
- [API & Frontend Surface](#api--frontend-surface)
- [Testing & Verification](#testing--verification)
- [Deployment (Render, Vercel & Docker)](#deployment-render-vercel--docker)
- [Known Limitations & Non-Goals](#known-limitations--non-goals)
- [Documentation Index](#documentation-index)

---

## Architecture Overview

```mermaid
flowchart LR
  UI["React + Vite SPA\n(Vercel / Render Static / Nginx)"] -->|HTTPS + Bearer JWT| API["Express API\n(Render Node / Docker)"]
  subgraph Backend["Backend Modular Monolith (backend/src)"]
    R["Routes & Validators\n(Express + Zod)"] --> C["Controllers"]
    C --> S["Domain Services\n(Auth, Event, Booking, Admin)"]
    S --> Repo["Drizzle Repositories\n(Dependency-Inverted Interfaces)"]
  end
  API --> Backend
  Repo -->|db.transaction + Row Locks| PG[("PostgreSQL 18\nusers · events · bookings · activity_logs")]
```

The backend separates HTTP transport (`routes/`, `controllers/`, `middleware/`, `validators/`), domain rules (`services/`), and persistence (`repositories/`, `db/`) behind explicit repository interfaces (`repositories/types.ts`). Both PostgreSQL-backed execution and isolated unit/integration tests depend on these contracts rather than raw SQL scattered across handlers.

---

## Engineering Guarantees & Design Decisions

### 1. Concurrency-Safe Seat Inventory
- **Zero overselling**: Ticket booking (`POST /api/events/:id/book`) executes inside a Drizzle `db.transaction` using an atomic conditional `UPDATE`:
  ```sql
  UPDATE events
  SET available_seats = available_seats - $1
  WHERE id = $2 AND available_seats >= $1 AND event_date > $3
  RETURNING *
  ```
  PostgreSQL row-level locking serializes concurrent reservations on the same event so `available_seats` never drops below `0` (enforced both in SQL `WHERE` and table `CHECK` constraints).
- **Immutable pricing snapshot**: `bookings.total_price` is computed and persisted from the locked `RETURNING` row at booking time (`ticket_price * tickets`), isolating historical bookings from future price edits.

### 2. Single Active Booking Rule & Idempotent Cancellation
- **One active booking per user per event**: Enforced in both the transactional service/repository path and PostgreSQL via the partial unique index `bookings_user_event_active_uidx` on `(user_id, event_id) WHERE status = 'CONFIRMED'`. Users can reserve multiple tickets in one booking, book multiple distinct events, and rebook an event after cancelling.
- **Owner-only, single-execution cancel**: `POST /api/bookings/:id/cancel` verifies strict ownership (`booking.userId === req.user.userId`, rejecting even `ADMIN` overrides with `403`), blocks cancellations on past events (`400`), and conditionally flips `status` from `CONFIRMED` to `CANCELLED` before restoring seats in the same transaction—preventing double seat restoration under concurrent cancel requests (`409`).

### 3. Security & Operational Hardening
- **Authentication & RBAC**: `bcrypt` password hashing (cost factor `12`), stateless HS256 JWTs (`authMiddleware.ts`), `USER` / `ADMIN` role guards, and explicit rejection of public `ADMIN` self-registration (`403`).
- **HTTP & Runtime Defenses**: `x-powered-by` disabled, defensive headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-site`, `Permissions-Policy`, `Content-Security-Policy`), `100kb` JSON body limit, and fixed-window IP rate limiting (`30 req / 15m` on `/api/auth`, `300 req / 15m` on `/api` outside test runtime).
- **Fail-fast production config**: `NODE_ENV=production` rejects missing `DATABASE_URL` or the default development `JWT_SECRET` at boot (`backend/src/config/env.ts`).
- **Privacy-preserving admin telemetry**: `GET /api/admin/overview` exposes aggregate metrics, seat occupancy, and `activity_logs` without leaking user emails, names, or password hashes.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 6, Tailwind CSS, React Router 7, React Hook Form, Axios |
| **Backend** | Node.js 22, Express, TypeScript, Zod, `jsonwebtoken`, `bcrypt` |
| **Database** | PostgreSQL 18, Drizzle ORM, `drizzle-kit` SQL migrations |
| **Testing** | Vitest, Supertest, React Testing Library, JSDOM |
| **Infrastructure** | Docker & Docker Compose (`nginx:1.27-alpine`, `node:22-alpine`, `postgres:18-alpine`), Render Blueprint, Vercel, GitHub Actions |

---

## Repository Structure

```text
.
├── backend/
│   ├── src/
│   │   ├── config/          # Zod-validated environment configuration (env.ts)
│   │   ├── controllers/     # Express request/response adapters
│   │   ├── db/              # Drizzle schema, pool/SSL setup, migrations, migrate/seed scripts
│   │   ├── middleware/      # JWT auth, RBAC, security headers, rate limiter, error handler
│   │   ├── repositories/    # Repository interfaces & Drizzle PostgreSQL implementations
│   │   ├── routes/          # /api/auth, /api/events, /api/bookings, /api/admin routers
│   │   ├── services/        # Business logic & transactional orchestration
│   │   ├── validators/      # Zod request/param/query schemas
│   │   ├── app.ts           # Express app factory (dependency-injectable for tests)
│   │   └── server.ts        # HTTP entrypoint & SIGINT/SIGTERM graceful shutdown
│   ├── Dockerfile
│   └── package.json
├── frontend/
│   ├── public/              # Static assets (favicon.svg)
│   ├── src/
│   │   ├── components/      # BrandLogo, Navbar, AuthPromptDialog, BookingForm, AdminEventForm, EventDetailsPanel
│   │   ├── context/         # AuthContext (JWT + localStorage session state)
│   │   ├── pages/           # Overview, Events, My Bookings, Admin Dashboard, Auth & Recovery pages
│   │   ├── services/        # Axios client & API adapters
│   │   └── styles/          # Wayfind design tokens & base stylesheet
│   ├── Dockerfile
│   ├── nginx.conf           # SPA fallback & /api reverse proxy for containerized serving
│   └── vercel.json          # SPA rewrite rules for Vercel
├── docs/                    # Architecture, API, Booking Flow, Deployment & Test Report docs
├── .github/workflows/ci.yml # CI pipeline: Postgres migrations, backend/frontend builds & tests, Docker validation
├── docker-compose.yml       # Local full-stack container orchestration
├── render.yaml              # Render Blueprint (PostgreSQL + Node API + Static Web)
└── PHASE_STATUS.md          # Phase delivery log
```

---

## Local Development Setup

### Prerequisites
- **Node.js 22+** and **npm**
- **PostgreSQL 16/18** (local service on `127.0.0.1:5432`, or Docker Compose on `127.0.0.1:5435`)

### Option 1: Local Node + PostgreSQL
1. **Configure environment files**:
   - Copy `backend/.env.example` to `backend/.env` and update values (`DATABASE_URL`, `TEST_DATABASE_URL`, `JWT_SECRET`, `ADMIN_*`).
   - Copy `frontend/.env.example` to `frontend/.env` (`VITE_API_BASE_URL=http://localhost:5000/api`).
2. **Apply migrations and seed the admin account**:
   ```bash
   cd backend
   npm ci
   npm run db:migrate
   npm run db:seed
   ```
3. **Start both development servers**:
   ```bash
   # Terminal 1 — Backend API (http://localhost:5000)
   cd backend
   npm run dev

   # Terminal 2 — Frontend SPA (http://localhost:5173)
   cd frontend
   npm ci
   npm run dev
   ```

### Option 2: Full-Stack via Docker Compose
```bash
docker compose up --build
```
- Frontend (Nginx): `http://localhost:5173` (proxies `/api/` to `backend:5000`)
- Backend API: `http://localhost:5000` (`GET /api/health`)
- PostgreSQL: `127.0.0.1:5435`

---

## Environment Configuration

### Backend (`backend/.env`)

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `development \| test \| production` |
| `PORT` | No | `5000` | HTTP listen port |
| `CORS_ORIGIN` | No | `http://localhost:5173` | Comma-separated allowed origins (trailing slashes normalized) |
| `DATABASE_URL` | Prod: **Yes** | — | PostgreSQL connection string (`DATABASE_SSL=true\|false` overrides auto-SSL) |
| `TEST_DATABASE_URL` | Tests | — | Target database for PostgreSQL integration & concurrency tests |
| `JWT_SECRET` | Prod: **Yes** | Dev fallback | Must be ≥ 16 chars; non-fallback secret required in production |
| `JWT_EXPIRES_IN` | No | `1d` | JWT expiration duration |
| `ADMIN_NAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Seed | — | Required when running `npm run db:seed` or `db:seed:synthetic` |
| `SYNTHETIC_USER_PASSWORD` | No | Dev password | Optional override for synthetic `USER` accounts |

### Frontend (`frontend/.env`)

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | No | `http://localhost:5000/api` | Base URL for Axios requests (`https://<api-host>/api` in production) |

---

## Database Migrations, Seeding & Reset

SQL migrations live under `backend/src/db/migrations/` and are tracked in version control.

```bash
cd backend
npm run db:migrate          # Apply pending Drizzle SQL migrations
npm run db:seed             # Idempotently create the configured ADMIN account
npm run db:seed:synthetic   # Local dev only (blocked when NODE_ENV=production)
npm run db:studio           # Launch Drizzle Studio on port 4983
```

### Synthetic Development Data (`db:seed:synthetic`)
Uses deterministic UUIDs inside a transaction so re-runs insert `0` duplicates and never double-decrement seats:
- Ensures the configured `ADMIN` exists via `seedAdmin`.
- Seeds **6** deterministic `USER` accounts (`aarav.mehta+syn@example.com` – `tara.iyer+syn@example.com`), **12** events (9 upcoming, 3 past, including a free tier and a sold-out event), and **14** bookings (`10` `CONFIRMED`, `4` `CANCELLED`).

### Resetting Local Data Safely
```sql
TRUNCATE TABLE activity_logs, bookings, events, users RESTART IDENTITY CASCADE;
```
Then re-run `npm run db:migrate`, `npm run db:seed`, and optionally `npm run db:seed:synthetic`.

---

## API & Frontend Surface

### Frontend Routes
- `/` — Overview dashboard with live clock, schedule snapshot metrics, multi-event star pinning, countdown spotlight, and category filters
- `/events` — Public upcoming event schedule, multi-field search (`GET /api/events/search`), sorting, inline details panel, and authenticated single-submission booking
- `/bookings` — Authenticated **My Bookings** history with inline confirmation before cancellation
- `/admin` — `ADMIN`-only dashboard: live KPI metrics, occupancy percentages, `activity_logs` feed, and full event CRUD + seat top-up + featured toggle
- `/login`, `/register`, `/forgot-password`, `/reset-password` — Authentication and password recovery flows

### Core API Endpoints
| Group | Endpoints |
| --- | --- |
| **Health** | `GET /api/health` |
| **Auth** | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` |
| **Events** | `GET /api/events`, `GET /api/events/search`, `POST /api/events` *(ADMIN)*, `PUT /api/events/:id` *(ADMIN)*, `POST /api/events/:id/add-seats` *(ADMIN)*, `DELETE /api/events/:id` *(ADMIN)* |
| **Bookings** | `POST /api/events/:id/book` *(Auth)*, `GET /api/bookings/me` *(Auth)*, `POST /api/bookings/:id/cancel` *(Owner)* |
| **Admin** | `GET /api/admin/overview` *(ADMIN)* |

See [docs/API.md](docs/API.md) for full request/response contracts and status codes.

---

## Testing & Verification

Ensure `TEST_DATABASE_URL` in `backend/.env` points to a migrated PostgreSQL test database before running the backend suite (concurrency, E2E pool-restart, and repository tests execute against real PostgreSQL).

```bash
# Backend: typecheck, compile, and run unit + API + concurrency + PostgreSQL E2E tests
cd backend
npm run typecheck
npm run build
npm test

# Frontend: typecheck, Vitest + React Testing Library tests, and Vite production build
cd frontend
npm run typecheck
npm test
npm run build
```

CI (`.github/workflows/ci.yml`) runs PostgreSQL 18 migrations, backend typecheck/build/tests, frontend build/tests, `docker compose config -q`, and Docker image builds on every push/PR to `main` or `master`.

---

## Deployment (Render, Vercel & Docker)

The recommended production topology splits hosting between **Render** (PostgreSQL + Node API) and **Vercel** (Vite SPA):

1. **Render (Database + API)**: Use [render.yaml](render.yaml) (Blueprint) or configure a Node web service with `rootDir: backend`, build command `npm ci --include=dev && npm run build && npm prune --omit=dev`, start command `node dist/db/migrate.js && node dist/server.js`, and health check `/api/health`. Run `node dist/db/seed.js` once via Render Shell after deployment.
2. **Vercel (Frontend)**: Import the repo with Root Directory `frontend`, preset `Vite`, and set `VITE_API_BASE_URL=https://<your-render-api>.onrender.com/api`. [frontend/vercel.json](frontend/vercel.json) handles SPA route rewrites.
3. **CORS**: Set `CORS_ORIGIN` on Render to your deployed Vercel origin(s) (comma-separated).

Full walkthroughs for split hosting, Render-only static hosting, and Docker deployments are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

---

## Known Limitations & Non-Goals

- **No transactional email / SMTP / OTP**: `POST /api/auth/forgot-password` returns a generic `200 OK` in production (suppressing `resetToken` outside `NODE_ENV=development`), and `/reset-password` supports email-based or token-based resets without live email delivery.
- **No payment gateway**: `ticket_price` and `total_price` model pricing and snapshots without external payment processing.

---

## Documentation Index

- [Architecture & Database Schema](docs/ARCHITECTURE.md)
- [API Reference](docs/API.md)
- [Booking & Cancellation Flow](docs/BOOKING-FLOW.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Test Execution Report](docs/TEST-REPORT.md)
- [Phase Status Tracker](PHASE_STATUS.md)
