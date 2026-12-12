# Incubyte Event Ticket Booking System

Incremental full-stack event ticket booking system built with a modular monolithic architecture.

## Tech Stack

- **Frontend**: React, TypeScript, Vite, Tailwind CSS, React Router, Axios, React Hook Form
- **Backend**: Node.js, Express.js, TypeScript, Zod, JWT, bcrypt
- **Database**: PostgreSQL, Drizzle ORM
- **Testing**: Vitest, Supertest, React Testing Library
- **DevOps**: Git, GitHub, Docker, GitHub Actions

## Local Setup

1. Start PostgreSQL (local PostgreSQL on `127.0.0.1:5432`, or Docker Compose on `127.0.0.1:5435`).
2. Configure environment variables:
   - Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL`, `TEST_DATABASE_URL`, `JWT_SECRET`, and `ADMIN_*`.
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
5. Run test suites:
   ```bash
   cd backend && npm test
   cd frontend && npm test
   ```

## API Endpoints

### Auth & Health
- `GET /api/health` — Public health check
- `POST /api/auth/register` — Register a `USER` account
- `POST /api/auth/login` — Authenticate and receive JWT
- `POST /api/auth/forgot-password` — Generate password reset token (logged in development)
- `POST /api/auth/reset-password` — Complete password reset using single-use token

### Events
- `GET /api/events` — List upcoming events (Authenticated)
- `GET /api/events/search` — Search events by name, venue, category, date range, and price range (Authenticated)
- `POST /api/events` — Create event (`ADMIN` only)
- `PUT /api/events/:id` — Update event (`ADMIN` only)
- `DELETE /api/events/:id` — Delete unbooked event (`ADMIN` only)
- `POST /api/events/:id/add-seats` — Safely increment available seats (`ADMIN` only)

### Bookings (Phase 2)
- `POST /api/events/:id/book` — Atomically reserve seats and create a `CONFIRMED` booking (Authenticated)
- `GET /api/bookings/me` — List logged-in user's bookings sorted newest first (Authenticated)
- `POST /api/bookings/:id/cancel` — Atomically cancel owner's `CONFIRMED` upcoming booking and restore seats (Authenticated)
