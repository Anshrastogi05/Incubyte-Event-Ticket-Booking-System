# Architecture Overview — Phase 1

## Modular Monolith Structure

The backend follows a layered modular monolith design with strict dependency inversion:

- `config/`: Environment loading and Zod validation (`env.ts`).
- `db/`: Drizzle ORM PostgreSQL schema (`schema.ts`), connection pool (`index.ts`), generated SQL migrations (`migrations/`), and environment-driven admin seed (`seed.ts`).
- `repositories/`: Data access interfaces (`types.ts`) and Drizzle PostgreSQL implementations (`userRepository.ts`, `eventRepository.ts`).
- `services/`: Business rules for authentication (`authService.ts`) and event management (`eventService.ts`).
- `validators/`: Zod schemas for request body, route parameters, and query filtering.
- `middleware/`: JWT authentication, role-based authorization (`authMiddleware.ts`), and centralized error mapping (`errorHandler.ts`).
- `controllers/` & `routes/`: Express HTTP adapters.

## Database Schema (Phase 1)

- `users`: `id` (UUID PK), `name`, `email` (UNIQUE), `password_hash`, `role` (`USER` | `ADMIN`), `created_at`
- `events`: `id` (UUID PK), `event_code` (UNIQUE), `name`, `venue`, `category`, `event_date`, `ticket_price` (`>= 0`), `available_seats` (`>= 0`), `created_at`
- `bookings`: `id` (UUID PK), `user_id` (FK -> `users.id`, `ON DELETE RESTRICT`), `event_id` (FK -> `events.id`, `ON DELETE RESTRICT`), `tickets` (`> 0`), `total_price` (`>= 0`), `booking_date`, `status` (`CONFIRMED` | `CANCELLED`)
