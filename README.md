# Incubyte Event Ticket Booking System

Incremental full-stack event ticket booking system built with a modular monolithic architecture.

## Tech Stack

- **Frontend**: React, TypeScript, Vite, Tailwind CSS, React Router, Axios, React Hook Form
- **Backend**: Node.js, Express.js, TypeScript, Zod, JWT, bcrypt
- **Database**: PostgreSQL, Drizzle ORM
- **Testing**: Vitest, Supertest, React Testing Library
- **DevOps**: Git, GitHub, Docker, GitHub Actions

## Documentation

- [Architecture & Database Schema](docs/ARCHITECTURE.md)
- [API Reference](docs/API.md)
- [Booking & Cancellation Flow](docs/BOOKING-FLOW.md)
- [Phase Status Tracker](PHASE_STATUS.md)

## Frontend Routes

- `/` — Overview command board with real-time upcoming schedule, live countdown spotlight, category filters, and per-user starred event pinning
- `/events` — Upcoming event discovery, multi-field search (`GET /api/events/search`), inline event details, and single-submission authenticated ticket booking (`POST /api/events/:id/book`)
- `/bookings` — Authenticated **My Bookings** history (`GET /api/bookings/me`) with confirmation-gated cancellation (`POST /api/bookings/:id/cancel`)
- `/admin` — Administrator-only **Admin Dashboard** displaying live PostgreSQL overview metrics (`GET /api/admin/overview`) and Event Management controls (`Create`, `Edit`, `View details`, `Add seats`, `Delete`)
- `/login`, `/register`, `/forgot-password`, `/reset-password` — Authentication and password recovery flows

## Local Setup

1. Start PostgreSQL (local PostgreSQL on `127.0.0.1:5432`, or Docker Compose on `127.0.0.1:5435`).
2. Configure environment variables:
   - Create `backend/.env` with `PORT`, `CORS_ORIGIN`, `DATABASE_URL`, `TEST_DATABASE_URL`, `JWT_SECRET`, `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and optional `SYNTHETIC_USER_PASSWORD`.
   - Copy `frontend/.env.example` to `frontend/.env` (`VITE_API_BASE_URL=http://localhost:5000/api`).
3. Run database migrations and seed the admin account:
   ```bash
   cd backend
   npm run db:migrate
   npm run db:seed
   ```
4. Start backend and frontend development servers:
   ```bash
   # Backend (http://localhost:5000)
   cd backend
   npm run dev

   # Frontend (http://localhost:5173)
   cd frontend
   npm run dev
   ```
5. Run test suites (set `TEST_DATABASE_URL` to run real PostgreSQL concurrency and Drizzle integration tests):
   ```powershell
   # Backend
   cd backend
   $env:TEST_DATABASE_URL="postgresql://postgres:<password>@127.0.0.1:5432/event_ticket_booking"
   npm test

   # Frontend
   cd frontend
   npm test
   ```

## Synthetic Development Data

A dedicated, idempotent synthetic seed script (`backend/src/db/seedSynthetic.ts`) generates realistic local development/testing records without modifying production seeding (`seed.ts`). It refuses to run when `NODE_ENV=production`.

### How to Run
```bash
cd backend
npm run db:seed:synthetic
```

- Requires `DATABASE_URL`, `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in `backend/.env`.
- Optional `SYNTHETIC_USER_PASSWORD` overrides the password used for synthetic `USER` accounts (defaults to a non-production dev password when `NODE_ENV !== 'production'`).
- Uses deterministic UUIDs and runs inside a PostgreSQL transaction, so re-running `npm run db:seed:synthetic` inserts `0` duplicate records and never double-decrements `available_seats`.

### What Data Gets Generated
- **Admin**: Ensures the environment-configured `ADMIN` user exists via `seedAdmin`.
- **Users (6)**: Six deterministic `USER` accounts (`aarav.mehta+syn@example.com` through `tara.iyer+syn@example.com`) with bcrypt-hashed passwords.
- **Events (12)**: Mix of **9 upcoming events** and **3 past events** across Technology, Music, Workshop, Sports, Theater, and Comedy (ticket prices from `0.00` to `349.99`, including one upcoming sold-out event with `0` available seats). Note: the existing `events` table stores `name`, `venue`, `category`, `event_date`, `ticket_price`, and `available_seats`, so `available_seats` is derived from each event's configured capacity minus `CONFIRMED` booking tickets.
- **Bookings (14)**: Mix of **10 `CONFIRMED`** and **4 `CANCELLED`** bookings across upcoming and past events, with `total_price = tickets * ticket_price` and `CONFIRMED` ticket sums within capacity.

### How to Reset the Local Database Safely
To wipe local development rows while keeping the schema and migrations intact:

```sql
-- Connect via: psql -h 127.0.0.1 -p 5432 -U postgres -d event_ticket_booking
TRUNCATE TABLE bookings, events, users RESTART IDENTITY CASCADE;
```

Then re-apply migrations (if needed) and re-seed:
```bash
cd backend
npm run db:migrate
npm run db:seed
npm run db:seed:synthetic
```
