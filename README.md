# Incubyte Event Ticket Booking System

Incremental full-stack event ticket booking system built with a modular monolithic architecture.

## Tech Stack

- **Frontend**: React, TypeScript, Vite, Tailwind CSS, React Router, Axios, React Hook Form
- **Backend**: Node.js, Express.js, TypeScript, Zod, JWT, bcrypt
- **Database**: PostgreSQL, Drizzle ORM
- **Testing**: Vitest, Supertest, React Testing Library
- **DevOps**: Git, GitHub, Docker, GitHub Actions

## Local Setup

1. Start PostgreSQL (via local PostgreSQL or Docker):
   ```bash
   docker compose up -d
   ```
2. Configure environment variables:
   - Copy `backend/.env.example` to `backend/.env` and update `DATABASE_URL`, `JWT_SECRET`, and `ADMIN_*` values.
   - Copy `frontend/.env.example` to `frontend/.env`.
3. Run database migrations and seed the admin account:
   ```bash
   cd backend
   npm run db:migrate
   npm run db:seed
   ```
4. Run tests and development servers:
   ```bash
   # Backend
   cd backend
   npm test
   npm run dev

   # Frontend
   cd frontend
   npm test
   npm run dev
   ```
