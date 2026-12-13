# Production Deployment Guide

This repository uses a modular monolithic architecture configured for container-based deployment via Docker (`backend/Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml`) and CI verification via `.github/workflows/ci.yml`. No cloud provider lock-in (e.g., Render/Railway/Cloud Run/VM) is hardcoded.

---

## 1. Existing Container & CI Architecture

- **PostgreSQL (`postgres:18-alpine`)**: Persistent `postgres_data` volume and `pg_isready` health check.
- **Backend (`backend/Dockerfile`)**:
  - Multi-stage `node:22-alpine` build running `npm ci`, TypeScript compilation (`npm run build`), `npm prune --omit=dev`, and non-root execution (`USER node`).
  - Runs automated Drizzle migrations (`node dist/db/migrate.js`) before starting Express (`node dist/server.js`), and exposes a `HEALTHCHECK` against `GET /api/health`.
- **Frontend (`frontend/Dockerfile` + `frontend/nginx.conf`)**:
  - Multi-stage build compiling static assets with `VITE_API_BASE_URL` (default `/api` in Docker Compose), served by `nginx:1.27-alpine` with SPA fallback (`try_files $uri $uri/ /index.html`), `/api/` reverse-proxy to `backend:5000`, and defensive headers.
- **GitHub Actions (`.github/workflows/ci.yml`)**:
  - **Backend job**: Boots PostgreSQL 18, runs `npm run db:migrate`, typechecks/builds, and executes the full Vitest suite (`unit`, `API`, `security`, `concurrency`, `PostgreSQL E2E`).
  - **Frontend job**: Builds TypeScript + Vite bundle and runs Vitest + React Testing Library tests.
  - **Docker job**: Validates `docker compose config -q` and builds both Docker images cleanly.

---

## 2. Production Environment Variables

### Backend (required in `NODE_ENV=production`)
| Variable | Requirement | Example / Notes |
| --- | --- | --- |
| `NODE_ENV` | Must be `production` | Enforces strict `env.ts` production checks |
| `PORT` | Integer port | `5000` |
| `DATABASE_URL` | Required PostgreSQL URI | `postgresql://<user>:<password>@<host>:5432/<db>?sslmode=require` (for managed PG) |
| `JWT_SECRET` | Required strong random secret (`>= 16` chars, must **not** equal dev fallback) | Generate with `openssl rand -hex 32` |
| `JWT_EXPIRES_IN` | Token TTL | `1d` |
| `CORS_ORIGIN` | Exact allowed frontend origin | `https://events.yourdomain.com` |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Required only when running `npm run db:seed` | Never bake `.env` into Docker images |

### Frontend (build-time)
| Variable | Notes |
| --- | --- |
| `VITE_API_BASE_URL` | Use `/api` behind same-origin Nginx (`docker-compose.yml`), or `https://api.yourdomain.com/api` when hosted on a separate origin |

---

## 3. SMTP & Email Delivery Status

- **Current Codebase Status**: **No SMTP transport or transactional email sender (or Email OTP verification) is implemented.**
  - `POST /api/auth/forgot-password` returns a generic `200 OK` message in `production` (and suppresses returning `resetToken` in JSON and console logs outside `NODE_ENV=development`).
  - Password recovery works directly via email on `/reset-password` or via single-use token.
- **If Email Delivery Is Enabled Later**: Add `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `MAIL_FROM` to environment configuration and integrate an approved mail transport in `AuthService.forgotPassword` without storing secrets in source control.

---

## 4. Production Preflight & Startup Checklist

1. **Provision PostgreSQL** (managed Postgres or Compose `postgres:18-alpine` with strong credentials).
2. **Apply Drizzle Migrations** (`node dist/db/migrate.js` automatically in container startup, or `npm run db:migrate`).
3. **Seed Initial Admin Once** (`ADMIN_NAME=... ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run db:seed`). Do **not** run `db:seed:synthetic` in production (`seedSynthetic.ts` explicitly rejects `NODE_ENV=production`).
4. **Verify Health & Connectivity**:
   - Confirm `GET /api/health` returns `200 OK` (`{"status":"ok","service":"event-ticket-booking-api"}`) with security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`).
   - Confirm frontend loads and fetches `GET /api/events` cleanly over configured `CORS_ORIGIN`.
   - Test Sign in (`POST /api/auth/login`), Event booking (`POST /api/events/:id/book`), Duplicate guard (`409`), and Admin event creation (`POST /api/events`).
