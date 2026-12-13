# Booking & Cancellation Flow

This document explains the booking engine architecture, transactional guarantees, concurrency protection, error-handling strategy, and test coverage for the **Incubyte Event Ticket Booking System**.

---

## 1. Booking Lifecycle

A booking moves through two terminal states defined by the `booking_status` PostgreSQL enum (`CONFIRMED`, `CANCELLED`):

```mermaid
stateDiagram-v2
    [*] --> CONFIRMED: POST /api/events/:id/book (max 1 active per user/event)
    CONFIRMED --> CANCELLED: POST /api/bookings/:id/cancel (owner, before eventDate)
    CANCELLED --> [*]: User may rebook event via POST /api/events/:id/book
    CANCELLED --> CANCELLED: Duplicate cancel rejected (409 Conflict)
```

1. **Create Booking (`POST /api/events/:id/book`)**:
   - Authenticated user submits `{ tickets }`.
   - Enforces at most **one active (`CONFIRMED`) booking per user per event** via an in-transaction check and PostgreSQL partial unique index `bookings_user_event_active_uidx` (`(user_id, event_id) WHERE status = 'CONFIRMED'`).
   - Reserves seats atomically, freezes `total_price = ticket_price * tickets` at booking time, stores `booking_date`, and sets `status = 'CONFIRMED'`.
2. **View My Bookings (`GET /api/bookings/me`)**:
   - Authenticated user retrieves only their own bookings joined with event metadata (`id`, `eventCode`, `name`, `venue`, `category`, `eventDate`, `ticketPrice`), ordered newest first (`booking_date DESC`).
   - Returns `{ bookings: [] }` when the user has no bookings.
3. **Cancel Booking & Rebooking (`POST /api/bookings/:id/cancel`)**:
   - Only the user who created the booking (never an `ADMIN` acting on another user's booking) may cancel it before the event starts.
   - Marks `status = 'CANCELLED'` and restores `tickets` back to `events.available_seats`. Because `bookings_user_event_active_uidx` is partial (`WHERE status = 'CONFIRMED'`), a user who cancels may later book that event again if seats remain.

---

## 2. Database Transaction Strategy

Both booking creation (`PgBookingRepository.createBookingTransactional`) and cancellation (`PgBookingRepository.cancelBookingTransactional`) execute inside Drizzle ORM PostgreSQL transactions (`db.transaction(async (tx) => { ... })`):

- **All-or-nothing atomicity**: Seat decrement and booking insertion (or booking cancellation and seat restoration) run on the same PostgreSQL connection inside `BEGIN ... COMMIT`.
- **Automatic rollback**: Any thrown validation error (`AppError`), PostgreSQL constraint violation (`CHECK`, `FOREIGN KEY`), or unexpected runtime error triggers `ROLLBACK`. Seats are never decremented without a persisted `CONFIRMED` booking, and a booking is never marked `CANCELLED` without restoring seats.
- **Database-level safety nets**: Schema constraints (`bookings_user_event_active_uidx`, `events_available_seats_non_negative`, `bookings_tickets_positive`, `bookings_total_price_non_negative`, and `ON DELETE restrict` foreign keys) enforce invariants even outside application logic. If PostgreSQL throws SQLSTATE `23505` on insert, `PgBookingRepository` maps it to `409 Conflict` and rolls back the seat decrement automatically.

---

## 3. Seat Reservation Logic

```mermaid
sequenceDiagram
    participant Client
    participant Auth as Auth Middleware
    participant Controller as BookingController
    participant Service as BookingService
    participant Repo as PgBookingRepository
    participant DB as PostgreSQL

    Client->>Auth: POST /api/events/:id/book (Bearer JWT, { tickets })
    Auth->>Controller: Attach req.user
    Controller->>Controller: Validate :id (UUID) & tickets (>0 int) via Zod
    Controller->>Service: bookTickets(userId, eventId, tickets)
    Service->>Repo: createBookingTransactional(...)
    Repo->>DB: BEGIN
    Repo->>DB: SELECT event WHERE id = eventId
    alt Event missing / past / 0 seats
        Repo-->>DB: ROLLBACK
        Repo-->>Client: 404 / 400 / 409
    else Valid upcoming event with seats
        Repo->>DB: UPDATE events SET available_seats = available_seats - tickets WHERE id = eventId AND available_seats >= tickets AND event_date > now RETURNING *
        alt 0 rows updated
            Repo-->>DB: ROLLBACK
            Repo-->>Client: 409 CONFLICT (Insufficient seats)
        else Seats reserved
            Repo->>DB: INSERT INTO bookings (..., total_price, status='CONFIRMED')
            Repo->>DB: COMMIT
            Repo-->>Client: 201 Created { booking }
        end
    end
```

- **Price snapshot immutability**: `total_price` is calculated inside the transaction using `updatedEvent.ticketPrice` returned by `UPDATE ... RETURNING *`. Future edits via `PUT /api/events/:id` do not alter historical booking totals.

---

## 4. Cancellation Logic

```mermaid
sequenceDiagram
    participant Client
    participant Controller as BookingController
    participant Repo as PgBookingRepository
    participant DB as PostgreSQL

    Client->>Controller: POST /api/bookings/:id/cancel (Bearer JWT)
    Controller->>Controller: Validate :id (UUID) via Zod
    Controller->>Repo: cancelBookingTransactional(bookingId, userId)
    Repo->>DB: BEGIN
    Repo->>DB: SELECT booking WHERE id = bookingId
    alt Missing / Not owner / Already CANCELLED
        Repo-->>DB: ROLLBACK
        Repo-->>Client: 404 / 403 / 409
    else Owner and CONFIRMED
        Repo->>DB: UPDATE bookings SET status = 'CANCELLED' WHERE id = bookingId AND user_id = userId AND status = 'CONFIRMED' RETURNING *
        alt 0 rows updated
            Repo-->>DB: ROLLBACK
            Repo-->>Client: 409 CONFLICT
        else Marked CANCELLED
            Repo->>DB: SELECT event_date FROM events WHERE id = eventId
            alt Event started (event_date <= now)
                Repo-->>DB: ROLLBACK
                Repo-->>Client: 400 BAD_REQUEST
            else Event upcoming
                Repo->>DB: UPDATE events SET available_seats = available_seats + tickets WHERE id = eventId RETURNING id
                Repo->>DB: COMMIT
                Repo-->>Client: 200 OK { booking }
            end
        end
    end
```

- **Strict ownership**: `existing.userId !== input.userId` always throws `403 FORBIDDEN` (no admin bypass).
- **Single-use cancellation**: Conditional `WHERE status = 'CONFIRMED'` ensures a booking can transition to `CANCELLED` only once.
- **Explicit restoration check**: `.returning({ id: events.id })` verifies the event row was updated; if 0 rows return, the transaction throws `NotFoundError` and rolls back the `CANCELLED` status update.

---

## 5. Concurrency Handling

### Concurrent Booking Race (e.g., 5 Remaining Seats: 4 vs 3 Tickets)
1. User A (`4` tickets) and User B (`3` tickets) enter `db.transaction` simultaneously.
2. Both execute the conditional `UPDATE events SET available_seats = available_seats - $1 WHERE id = $2 AND available_seats >= $1 AND event_date > $3 RETURNING *`.
3. PostgreSQL acquires an exclusive row-level write lock on the `events` row for the first transaction (e.g., User A), which decrements `available_seats` from `5` to `1`, inserts its `CONFIRMED` booking, and commits.
4. User B's `UPDATE` waits for User A's lock, then re-evaluates `WHERE available_seats >= 3` against the newly committed row (`available_seats = 1`).
5. The predicate evaluates to `false`, returning **0 rows**. User B receives `409 Conflict` and rolls back, guaranteeing `available_seats` never becomes negative and only one `CONFIRMED` booking is persisted.

### Concurrent Cancellation Race
If two `POST /api/bookings/:id/cancel` requests for the same `CONFIRMED` booking execute concurrently, PostgreSQL serializes `UPDATE bookings SET status = 'CANCELLED' WHERE id = $1 AND user_id = $2 AND status = 'CONFIRMED' RETURNING *`. Only the first request matches a row (`200 OK`, seats restored once); the second receives 0 rows (`409 Conflict`, no duplicate seat restoration).

---

## 6. Error-Handling Strategy

Validation uses **Zod** (`bookEventSchema`, `bookingIdParamSchema`, `eventIdParamSchema`), business errors use typed `AppError` subclasses (`BadRequestError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, `ConflictError`), and [errorHandler.ts](../backend/src/middleware/errorHandler.ts) maps all errors to consistent JSON without exposing SQL details or stack traces:

| Scenario | HTTP Status | Error Code |
| --- | --- | --- |
| Missing / invalid JWT | `401` | `UNAUTHORIZED` |
| Invalid event/booking UUID or invalid `tickets` (`0`, negative, decimal, missing) | `400` | `VALIDATION_ERROR` |
| Past event booking or cancellation after event start | `400` | `BAD_REQUEST` |
| Cancelling another user's booking (including `ADMIN`) | `403` | `FORBIDDEN` |
| Event or booking not found | `404` | `NOT_FOUND` |
| Sold-out event, insufficient seats, duplicate active booking, already-cancelled booking, or FK violation | `409` | `CONFLICT` / `FOREIGN_KEY_CONSTRAINT` |
| PostgreSQL unreachable (`ECONNREFUSED`, `AggregateError`) | `503` | `DATABASE_UNAVAILABLE` |

---

## 7. Test Coverage

All booking behavior is verified via **Red-Green-Refactor** across two complementary suites:

1. **API & Business-Rule Tests ([booking.test.ts](../backend/src/tests/booking.test.ts) — `13` tests)**:
   - Booking creation: authentication guard, UUID & Zod `tickets` validation (`0`, negative, decimal, missing), nonexistent event (`404`), past event (`400`), sold-out / insufficient seats (`409`), single-ticket (`1`) and multi-ticket (`2`) bookings, duplicate active booking rejection (`409`), bookings across different events, rebooking after cancellation, seat decrement, and booking-time `totalPrice` immutability across later price changes.
   - My Bookings (`GET /api/bookings/me`): authentication guard, empty list (`[]`), user isolation, newest-first sorting, event metadata, and price/status accuracy.
   - Cancellation (`POST /api/bookings/:id/cancel`): authentication guard, UUID validation, nonexistent booking (`404`), non-owner & `ADMIN` rejection (`403`), seat restoration, double-cancellation rejection (`409`), and past-event cancellation rejection (`400`).
2. **Real PostgreSQL Concurrency & Rollback Integration Tests ([booking.concurrency.test.ts](../backend/src/tests/booking.concurrency.test.ts) — `6` tests)**:
   - Concurrent booking race (`4` vs `3` tickets out of `5` seats -> `[201, 409]`, `available_seats >= 0`, `1` `CONFIRMED` row).
   - Price snapshot persistence & `GET /api/bookings/me` against live PostgreSQL.
   - Concurrent duplicate cancellation race (`[200, 409]`, seats restored strictly once).
   - Transaction rollback on booking insertion failure (FK violation leaves `available_seats` unchanged).
   - Transaction rollback on simulated cancellation seat-restoration failure (booking status stays `CONFIRMED` and seats remain unchanged).
   - Concurrent duplicate booking requests from the same user (`Promise.all` -> `[201, 409]`, single `CONFIRMED` row) followed by cancellation and successful rebooking in PostgreSQL.
