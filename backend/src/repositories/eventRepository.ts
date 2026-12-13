import { and, asc, eq, gte, ilike, lte, sql, type SQL } from 'drizzle-orm';
import { type Database } from '../db';
import { bookings, events, type EventRow } from '../db/schema';
import {
  type CreateEventInput,
  type EventRecord,
  type EventSearchFilters,
  type IEventRepository,
  type UpdateEventInput,
} from './types';

function mapEventRow(row: EventRow): EventRecord {
  return {
    id: row.id,
    eventCode: row.eventCode,
    name: row.name,
    description: row.description ?? null,
    venue: row.venue,
    category: row.category,
    eventDate: row.eventDate,
    ticketPrice: Number(row.ticketPrice),
    availableSeats: row.availableSeats,
    isFeatured: row.isFeatured,
    createdAt: row.createdAt,
  };
}

export class PgEventRepository implements IEventRepository {
  constructor(private readonly db: Database) {}

  async create(input: CreateEventInput): Promise<EventRecord> {
    const [row] = await this.db
      .insert(events)
      .values({
        eventCode: input.eventCode,
        name: input.name,
        description: input.description ?? null,
        venue: input.venue,
        category: input.category,
        eventDate: input.eventDate,
        ticketPrice: input.ticketPrice.toFixed(2),
        availableSeats: input.availableSeats,
        isFeatured: input.isFeatured ?? false,
      })
      .returning();

    return mapEventRow(row);
  }

  async findById(id: string): Promise<EventRecord | null> {
    const [row] = await this.db.select().from(events).where(eq(events.id, id)).limit(1);
    return row ? mapEventRow(row) : null;
  }

  async findByEventCode(eventCode: string): Promise<EventRecord | null> {
    const [row] = await this.db
      .select()
      .from(events)
      .where(eq(events.eventCode, eventCode))
      .limit(1);

    return row ? mapEventRow(row) : null;
  }

  async findUpcoming(referenceDate: Date = new Date()): Promise<EventRecord[]> {
    const rows = await this.db
      .select()
      .from(events)
      .where(gte(events.eventDate, referenceDate))
      .orderBy(asc(events.eventDate));

    return rows.map(mapEventRow);
  }

  async findAll(): Promise<EventRecord[]> {
    const rows = await this.db.select().from(events).orderBy(asc(events.eventDate));
    return rows.map(mapEventRow);
  }

  async search(filters: EventSearchFilters): Promise<EventRecord[]> {
    const conditions: SQL[] = [];

    if (filters.name) {
      conditions.push(ilike(events.name, `%${filters.name}%`));
    }
    if (filters.venue) {
      conditions.push(ilike(events.venue, `%${filters.venue}%`));
    }
    if (filters.category) {
      conditions.push(ilike(events.category, `%${filters.category}%`));
    }
    if (filters.startDate) {
      conditions.push(gte(events.eventDate, filters.startDate));
    }
    if (filters.endDate) {
      conditions.push(lte(events.eventDate, filters.endDate));
    }
    if (filters.minPrice !== undefined) {
      conditions.push(gte(events.ticketPrice, filters.minPrice.toFixed(2)));
    }
    if (filters.maxPrice !== undefined) {
      conditions.push(lte(events.ticketPrice, filters.maxPrice.toFixed(2)));
    }

    const query =
      conditions.length > 0
        ? this.db
            .select()
            .from(events)
            .where(and(...conditions))
            .orderBy(asc(events.eventDate))
        : this.db.select().from(events).orderBy(asc(events.eventDate));

    const rows = await query;
    return rows.map(mapEventRow);
  }

  async update(id: string, input: UpdateEventInput): Promise<EventRecord | null> {
    const values: Partial<typeof events.$inferInsert> = {};

    if (input.eventCode !== undefined) values.eventCode = input.eventCode;
    if (input.name !== undefined) values.name = input.name;
    if (input.description !== undefined) values.description = input.description;
    if (input.venue !== undefined) values.venue = input.venue;
    if (input.category !== undefined) values.category = input.category;
    if (input.eventDate !== undefined) values.eventDate = input.eventDate;
    if (input.ticketPrice !== undefined) values.ticketPrice = input.ticketPrice.toFixed(2);
    if (input.availableSeats !== undefined) values.availableSeats = input.availableSeats;
    if (input.isFeatured !== undefined) values.isFeatured = input.isFeatured;

    if (Object.keys(values).length === 0) {
      return this.findById(id);
    }

    const [row] = await this.db
      .update(events)
      .set(values)
      .where(eq(events.id, id))
      .returning();

    return row ? mapEventRow(row) : null;
  }

  async hasBookings(eventId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: bookings.id })
      .from(bookings)
      .where(eq(bookings.eventId, eventId))
      .limit(1);

    return Boolean(row);
  }

  async delete(id: string): Promise<boolean> {
    const deleted = await this.db
      .delete(events)
      .where(eq(events.id, id))
      .returning({ id: events.id });

    return deleted.length > 0;
  }

  async addSeats(id: string, quantity: number): Promise<EventRecord | null> {
    const [row] = await this.db
      .update(events)
      .set({
        availableSeats: sql`${events.availableSeats} + ${quantity}`,
      })
      .where(eq(events.id, id))
      .returning();

    return row ? mapEventRow(row) : null;
  }
}
