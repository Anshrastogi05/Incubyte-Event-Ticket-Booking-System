import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const userRoleEnum = pgEnum('user_role', ['USER', 'ADMIN']);
export const bookingStatusEnum = pgEnum('booking_status', ['CONFIRMED', 'CANCELLED']);

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 120 }).notNull(),
    email: varchar('email', { length: 255 }).notNull().unique(),
    passwordHash: varchar('password_hash', { length: 255 }).notNull(),
    role: userRoleEnum('role').notNull().default('USER'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('users_role_idx').on(table.role)],
);

export const events = pgTable(
  'events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventCode: varchar('event_code', { length: 64 }).notNull().unique(),
    name: varchar('name', { length: 200 }).notNull(),
    venue: varchar('venue', { length: 200 }).notNull(),
    category: varchar('category', { length: 100 }).notNull(),
    eventDate: timestamp('event_date', { withTimezone: true }).notNull(),
    ticketPrice: numeric('ticket_price', { precision: 10, scale: 2 }).notNull(),
    availableSeats: integer('available_seats').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('events_event_date_idx').on(table.eventDate),
    index('events_category_idx').on(table.category),
    index('events_venue_idx').on(table.venue),
    index('events_ticket_price_idx').on(table.ticketPrice),
    check('events_ticket_price_non_negative', sql`${table.ticketPrice} >= 0`),
    check('events_available_seats_non_negative', sql`${table.availableSeats} >= 0`),
  ],
);

export const bookings = pgTable(
  'bookings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'restrict' }),
    tickets: integer('tickets').notNull(),
    totalPrice: numeric('total_price', { precision: 10, scale: 2 }).notNull(),
    bookingDate: timestamp('booking_date', { withTimezone: true }).notNull().defaultNow(),
    status: bookingStatusEnum('status').notNull().default('CONFIRMED'),
  },
  (table) => [
    index('bookings_user_id_idx').on(table.userId),
    index('bookings_event_id_idx').on(table.eventId),
    index('bookings_status_idx').on(table.status),
    check('bookings_tickets_positive', sql`${table.tickets} > 0`),
    check('bookings_total_price_non_negative', sql`${table.totalPrice} >= 0`),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
export type EventRow = typeof events.$inferSelect;
export type NewEventRow = typeof events.$inferInsert;
export type BookingRow = typeof bookings.$inferSelect;
export type NewBookingRow = typeof bookings.$inferInsert;
