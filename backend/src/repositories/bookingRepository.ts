import { and, desc, eq, gt, gte, sql } from 'drizzle-orm';
import { type Database } from '../db';
import { bookings, events, type BookingRow } from '../db/schema';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors';
import {
  type BookingRecord,
  type BookingSystemSummary,
  type BookingWithEventRecord,
  type CancelBookingTransactionalInput,
  type CreateBookingTransactionalInput,
  type IBookingRepository,
} from './types';

function mapBookingRow(row: BookingRow): BookingRecord {
  return {
    id: row.id,
    userId: row.userId,
    eventId: row.eventId,
    tickets: row.tickets,
    totalPrice: Number(row.totalPrice),
    bookingDate: row.bookingDate,
    status: row.status,
  };
}

function isActiveBookingUniqueError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const pgError = (error as { cause?: unknown }).cause ?? error;
  if (!pgError || typeof pgError !== 'object') {
    return false;
  }
  const { code, constraint } = pgError as { code?: string; constraint?: string };
  return (
    code === '23505' &&
    (!constraint || constraint === 'bookings_user_event_active_uidx')
  );
}

export class PgBookingRepository implements IBookingRepository {
  constructor(private readonly db: Database) { }

  async createBookingTransactional(
    input: CreateBookingTransactionalInput,
  ): Promise<BookingRecord> {
    const now = input.now ?? new Date();

    try {
      return await this.db.transaction(async (tx) => {
        const [event] = await tx
          .select()
          .from(events)
          .where(eq(events.id, input.eventId))
          .limit(1);

        if (!event) {
          throw new NotFoundError('Event not found');
        }
        if (event.eventDate.getTime() <= now.getTime()) {
          throw new BadRequestError('Cannot book tickets for a past event');
        }

        const [existingActive] = await tx
          .select({ id: bookings.id })
          .from(bookings)
          .where(
            and(
              eq(bookings.userId, input.userId),
              eq(bookings.eventId, input.eventId),
              eq(bookings.status, 'CONFIRMED'),
            ),
          )
          .limit(1);

        if (existingActive) {
          throw new ConflictError('You already have an active booking for this event');
        }

        if (event.availableSeats === 0) {
          throw new ConflictError('Event is sold out');
        }

        const [updatedEvent] = await tx
          .update(events)
          .set({
            availableSeats: sql`${events.availableSeats} - ${input.tickets}`,
          })
          .where(
            and(
              eq(events.id, input.eventId),
              gte(events.availableSeats, input.tickets),
              gt(events.eventDate, now),
            ),
          )
          .returning();

        if (!updatedEvent) {
          throw new ConflictError('Not enough available seats for the requested ticket quantity');
        }

        const totalPrice = Number((Number(updatedEvent.ticketPrice) * input.tickets).toFixed(2));

        const [bookingRow] = await tx
          .insert(bookings)
          .values({
            userId: input.userId,
            eventId: input.eventId,
            tickets: input.tickets,
            totalPrice: totalPrice.toFixed(2),
            status: 'CONFIRMED',
          })
          .returning();

        return mapBookingRow(bookingRow);
      });
    } catch (error) {
      if (isActiveBookingUniqueError(error)) {
        throw new ConflictError('You already have an active booking for this event');
      }
      throw error;
    }
  }

  async cancelBookingTransactional(
    input: CancelBookingTransactionalInput,
  ): Promise<BookingRecord> {
    const now = input.now ?? new Date();

    return this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(bookings)
        .where(eq(bookings.id, input.bookingId))
        .limit(1);

      if (!existing) {
        throw new NotFoundError('Booking not found');
      }
      if (existing.userId !== input.userId) {
        throw new ForbiddenError('You can only cancel your own bookings');
      }
      if (existing.status === 'CANCELLED') {
        throw new ConflictError('Booking is already cancelled');
      }

      const [cancelled] = await tx
        .update(bookings)
        .set({ status: 'CANCELLED' })
        .where(
          and(
            eq(bookings.id, input.bookingId),
            eq(bookings.userId, input.userId),
            eq(bookings.status, 'CONFIRMED'),
          ),
        )
        .returning();

      if (!cancelled) {
        throw new ConflictError('Booking is already cancelled');
      }

      const [event] = await tx
        .select({ id: events.id, eventDate: events.eventDate })
        .from(events)
        .where(eq(events.id, cancelled.eventId))
        .limit(1);

      if (!event) {
        throw new NotFoundError('Associated event not found');
      }
      if (event.eventDate.getTime() <= now.getTime()) {
        throw new BadRequestError('Cannot cancel booking for a past event');
      }

      const [restoredEvent] = await tx
        .update(events)
        .set({
          availableSeats: sql`${events.availableSeats} + ${cancelled.tickets}`,
        })
        .where(eq(events.id, cancelled.eventId))
        .returning({ id: events.id });

      if (!restoredEvent) {
        throw new NotFoundError('Failed to restore seats for associated event');
      }

      return mapBookingRow(cancelled);
    });
  }

  async findById(id: string): Promise<BookingRecord | null> {
    const [row] = await this.db.select().from(bookings).where(eq(bookings.id, id)).limit(1);
    return row ? mapBookingRow(row) : null;
  }

  async findByUserId(userId: string): Promise<BookingWithEventRecord[]> {
    const rows = await this.db
      .select({
        booking: bookings,
        event: {
          id: events.id,
          eventCode: events.eventCode,
          name: events.name,
          venue: events.venue,
          category: events.category,
          eventDate: events.eventDate,
          ticketPrice: events.ticketPrice,
        },
      })
      .from(bookings)
      .innerJoin(events, eq(bookings.eventId, events.id))
      .where(eq(bookings.userId, userId))
      .orderBy(desc(bookings.bookingDate));

    return rows.map(({ booking, event }) => ({
      ...mapBookingRow(booking),
      event: {
        id: event.id,
        eventCode: event.eventCode,
        name: event.name,
        venue: event.venue,
        category: event.category,
        eventDate: event.eventDate,
        ticketPrice: Number(event.ticketPrice),
      },
    }));
  }

  async getConfirmedTicketsCount(eventId: string): Promise<number> {
    const [row] = await this.db
      .select({
        confirmedTickets: sql<number>`cast(coalesce(sum(${bookings.tickets}), 0) as int)`,
      })
      .from(bookings)
      .where(and(eq(bookings.eventId, eventId), eq(bookings.status, 'CONFIRMED')));

    return Number(row?.confirmedTickets ?? 0);
  }

  async getSystemSummary(): Promise<BookingSystemSummary> {
    const [totals] = await this.db
      .select({
        totalBookings: sql<number>`cast(count(*) as int)`,
        confirmedBookings: sql<number>`cast(coalesce(sum(case when ${bookings.status} = 'CONFIRMED' then 1 else 0 end), 0) as int)`,
        cancelledBookings: sql<number>`cast(coalesce(sum(case when ${bookings.status} = 'CANCELLED' then 1 else 0 end), 0) as int)`,
        totalTicketsBooked: sql<number>`cast(coalesce(sum(case when ${bookings.status} = 'CONFIRMED' then ${bookings.tickets} else 0 end), 0) as int)`,
      })
      .from(bookings);

    const perEventRows = await this.db
      .select({
        eventId: bookings.eventId,
        confirmedTickets: sql<number>`cast(coalesce(sum(${bookings.tickets}), 0) as int)`,
      })
      .from(bookings)
      .where(eq(bookings.status, 'CONFIRMED'))
      .groupBy(bookings.eventId);

    const confirmedTicketsByEvent: Record<string, number> = {};
    for (const row of perEventRows) {
      confirmedTicketsByEvent[row.eventId] = Number(row.confirmedTickets);
    }

    return {
      totalBookings: Number(totals?.totalBookings ?? 0),
      confirmedBookings: Number(totals?.confirmedBookings ?? 0),
      cancelledBookings: Number(totals?.cancelledBookings ?? 0),
      totalTicketsBooked: Number(totals?.totalTicketsBooked ?? 0),
      confirmedTicketsByEvent,
    };
  }
}
