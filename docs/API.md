# API Documentation — Incubyte Event Ticket Booking System

Base URL (local development): `http://localhost:5000/api`

All JSON endpoints enforce:
- **HTTP security headers**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-site`, `Permissions-Policy`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, and `x-powered-by` disabled.
- **Rate limiting (non-test runtime)**: Fixed-window IP limits of `300` requests / `15m` across `/api` and `30` requests / `15m` across `/api/auth` (`429 RATE_LIMIT_EXCEEDED` with `Retry-After`).
- **Payload cap**: `100kb` JSON body limit.
- **Validation & error envelope**: Zod validation and centralized error handling (`errorHandler.ts`) return:
  ```json
  {
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Validation failed",
      "details": [{ "path": "email", "message": "Invalid email address" }]
    }
  }
  ```

---

## Health Check

### `GET /api/health`
- **Auth**: Public
- **Response (`200 OK`)**:
  ```json
  { "status": "ok", "service": "event-ticket-booking-api" }
  ```

---

## Authentication (`/api/auth`)

### `POST /api/auth/register`
- **Auth**: Public (public `ADMIN` registration is rejected with `403 Forbidden`)
- **Body**:
  - `name`: string (`2..120` chars)
  - `email`: valid email (`<= 255` chars)
  - `password`: `8..128` chars, must include lowercase, uppercase, and digit
  - `role` *(optional)*: only `'USER'` allowed; any other value returns `403`
- **Responses**:
  - `201 Created`: `{ user: { id, name, email, role, createdAt }, token }`
  - `400 VALIDATION_ERROR` | `403 FORBIDDEN` | `409 CONFLICT` (duplicate email)

### `POST /api/auth/login`
- **Auth**: Public
- **Body**: `{ email, password }`
- **Responses**:
  - `200 OK`: `{ user: { id, name, email, role, createdAt }, token }`
  - `400 VALIDATION_ERROR` | `401 UNAUTHORIZED` (invalid email or password)

### `POST /api/auth/forgot-password`
- **Auth**: Public
- **Body**: `{ email }`
- **Responses**:
  - `200 OK`: `{ message }` (`resetToken` is returned only when `NODE_ENV=development` and the account exists)

### `POST /api/auth/reset-password`
- **Auth**: Public
- **Body**: `{ password, token?, email? }` (at least one of `token` or `email` required)
- **Responses**:
  - `200 OK`: `{ message: "Password has been reset successfully." }`
  - `400 VALIDATION_ERROR` | `401 UNAUTHORIZED` (invalid/expired token) | `404 NOT_FOUND` (account not found for email)

> **Audit Note**: Email OTP verification is not currently implemented in this codebase.

---

## Events (`/api/events`)

### `GET /api/events`
- **Auth**: Public
- **Description**: Lists upcoming events (`eventDate >= now`) ordered chronologically (`event_date ASC`).
- **Response (`200 OK`)**: `{ events: EventRecord[] }`

### `GET /api/events/search`
- **Auth**: Public
- **Query parameters** (all optional):
  - `name`, `venue`, `category` (case-insensitive substring match)
  - `startDate`, `endDate` (ISO/date strings; `startDate <= endDate`)
  - `minPrice`, `maxPrice` (non-negative numbers; `minPrice <= maxPrice`)
- **Responses**:
  - `200 OK`: `{ events: EventRecord[] }`
  - `400 VALIDATION_ERROR` (invalid ranges or types)

### `POST /api/events`
- **Auth**: `Bearer <JWT>` + `ADMIN` role required
- **Body**:
  - `eventCode`: string (`1..64`, unique)
  - `name`: string (`1..200`)
  - `description`: optional string (`<= 2000`) or `null`
  - `venue`: string (`1..200`)
  - `category`: string (`1..100`)
  - `eventDate`: future date/ISO timestamp
  - `ticketPrice`: finite number (`>= 0`)
  - `availableSeats`: integer (`>= 0`)
  - `isFeatured`: optional boolean (defaults `false`)
- **Responses**:
  - `201 Created`: `{ event }`
  - `400 VALIDATION_ERROR` | `401 UNAUTHORIZED` | `403 FORBIDDEN` | `409 CONFLICT` (duplicate `eventCode`)

### `PUT /api/events/:id`
- **Auth**: `Bearer <JWT>` + `ADMIN` role required
- **Params**: `id` (UUID)
- **Body** (at least one field required): `eventCode`, `name`, `description`, `venue`, `category`, `eventDate` (future), `ticketPrice` (`>= 0`), `availableSeats` (`>= 0`), `totalSeats` (`>= confirmedTickets`), `isFeatured` (boolean)
- **Responses**:
  - `200 OK`: `{ event }`
  - `400 VALIDATION_ERROR` (or `totalSeats` lower than booked seats) | `401` | `403` | `404` | `409`

### `POST /api/events/:id/add-seats`
- **Auth**: `Bearer <JWT>` + `ADMIN` role required
- **Params**: `id` (UUID)
- **Body**: `{ quantity }` (positive integer `>= 1`)
- **Responses**:
  - `200 OK`: `{ event }` (available seats incremented atomically and logged to `activity_logs`)
  - `400` | `401` | `403` | `404`

### `DELETE /api/events/:id`
- **Auth**: `Bearer <JWT>` + `ADMIN` role required
- **Params**: `id` (UUID)
- **Responses**:
  - `200 OK`: `{ message: "Event deleted successfully" }`
  - `400` | `401` | `403` | `404` | `409 CONFLICT` (preserved when bookings exist)

---

## Bookings (`/api/events/:id/book` & `/api/bookings`)

### `POST /api/events/:id/book`
- **Auth**: `Bearer <JWT>`
- **Params**: `id` (event UUID)
- **Body**: `{ tickets }` (positive integer `>= 1`)
- **Business Rules**:
  - Enforces one `CONFIRMED` booking per user per event via transactional check and PostgreSQL partial unique index `bookings_user_event_active_uidx`.
  - Atomically decrements `available_seats` (`WHERE available_seats >= tickets AND event_date > now`) and freezes `total_price = ticket_price * tickets`.
- **Responses**:
  - `201 Created`: `{ booking }`
  - `400` (invalid UUID/tickets or past event) | `401` | `404` | `409` (already booked, sold out, or insufficient seats)

### `GET /api/bookings/me`
- **Auth**: `Bearer <JWT>`
- **Description**: Returns only the authenticated user's `CONFIRMED` and `CANCELLED` bookings joined with event fields, sorted newest first (`booking_date DESC`).
- **Response (`200 OK`)**: `{ bookings: BookingWithEventRecord[] }`

### `POST /api/bookings/:id/cancel`
- **Auth**: `Bearer <JWT>`
- **Params**: `id` (booking UUID)
- **Business Rules**:
  - Only the booking owner (`booking.userId === req.user.userId`) may cancel; admins cannot cancel other users' bookings (`403 Forbidden`).
  - Only `CONFIRMED` bookings for upcoming events (`event_date > now`) can be cancelled; restores exact reserved seats once in a PostgreSQL transaction.
- **Responses**:
  - `200 OK`: `{ booking }` (`status: "CANCELLED"`)
  - `400` (past event or invalid UUID) | `401` | `403` | `404` | `409` (already cancelled)

---

## Admin Operations (`/api/admin`)

### `GET /api/admin/overview`
- **Auth**: `Bearer <JWT>` + `ADMIN` role required
- **Response (`200 OK`)**:
  ```json
  {
    "metrics": {
      "totalEvents": 12,
      "upcomingEvents": 9,
      "totalBookings": 19,
      "confirmedBookings": 14,
      "cancelledBookings": 5,
      "totalTicketsBooked": 42
    },
    "events": [
      {
        "id": "...",
        "eventCode": "EVT-SYN-01",
        "name": "Distributed Systems Summit",
        "description": "...",
        "venue": "...",
        "category": "Technology",
        "eventDate": "...",
        "ticketPrice": 150,
        "availableSeats": 144,
        "isFeatured": false,
        "confirmedTickets": 6,
        "bookedSeats": 6,
        "totalSeats": 150,
        "occupancyPercentage": 4
      }
    ],
    "recentActivity": [
      {
        "id": "...",
        "actionType": "BOOKING_CREATED",
        "actorId": "...",
        "eventId": "...",
        "bookingId": "...",
        "summary": "Booked 2 tickets for \"Distributed Systems Summit\".",
        "createdAt": "..."
      }
    ]
  }
  ```
- **Privacy Guarantee**: Does not expose user names, emails, or password hashes.
