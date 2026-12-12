# Architecture Overview

## Modular Monolith Structure

The backend follows a layered modular monolith design with strict dependency inversion:

- `config/`: Environment loading and Zod validation (`env.ts`).
- `db/`: Drizzle ORM PostgreSQL schema (`schema.ts`), connection pool (`index.ts`), generated SQL migrations (`migrations/`), and environment-driven admin seed (`seed.ts`).
- `repositories/`: Data access interfaces (`types.ts`) and Drizzle PostgreSQL implementations (`userRepository.ts`, `eventRepository.ts`, `bookingRepository.ts`).
- `services/`: Business rules for authentication (`authService.ts`), event management (`eventService.ts`), and ticket booking (`bookingService.ts`).
- `validators/`: Zod schemas for request body, route parameters, and query filtering.
- `middleware/`: JWT authentication, role-based authorization (`authMiddleware.ts`), and centralized error mapping (`errorHandler.ts`).
- `controllers/` & `routes/`: Express HTTP adapters (`authRoutes.ts`, `eventRoutes.ts`, `bookingRoutes.ts`).

## Database Schema

- `users`: `id` (UUID PK), `name`, `email` (UNIQUE), `password_hash`, `role` (`USER` | `ADMIN`), `created_at`
- `events`: `id` (UUID PK), `event_code` (UNIQUE), `name`, `venue`, `category`, `event_date`, `ticket_price` (`>= 0`), `available_seats` (`>= 0`), `created_at`
- `bookings`: `id` (UUID PK), `user_id` (FK -> `users.id`, `ON DELETE RESTRICT`), `event_id` (FK -> `events.id`, `ON DELETE RESTRICT`), `tickets` (`> 0`), `total_price` (`>= 0`), `booking_date`, `status` (`CONFIRMED` | `CANCELLED`)

## Booking Concurrency & Transaction Safety

Both booking creation and cancellation execute inside Drizzle PostgreSQL transactions (`db.transaction`):

1. **Booking (`POST /api/events/:id/book`)**:
   - Executes `UPDATE events SET available_seats = available_seats - $1 WHERE id = $2 AND available_seats >= $1 AND event_date > $3 RETURNING *`.
   - PostgreSQL acquires an exclusive row lock on the target `events` row and re-evaluates `available_seats >= $1` after any concurrent transaction commits, guaranteeing zero overselling and non-negative seat counts.
   - Inserts into `bookings` with `total_price` frozen from the `RETURNING` row's `ticket_price`; any failure rolls back the entire transaction.
2. **Cancellation (`POST /api/bookings/:id/cancel`)**:
   - Executes conditional `UPDATE bookings SET status = 'CANCELLED' WHERE id = $1 AND user_id = $2 AND status = 'CONFIRMED' RETURNING *`, ensuring concurrent cancel calls cannot restore seats twice.
   - Verifies the event is still upcoming and restores `available_seats` in the same transaction.
