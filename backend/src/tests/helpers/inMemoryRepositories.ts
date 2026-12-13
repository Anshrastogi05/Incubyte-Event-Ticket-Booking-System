import { randomUUID } from 'node:crypto';
import {
  type ActivityLogRecord,
  type BookingRecord,
  type BookingSystemSummary,
  type BookingWithEventRecord,
  type CancelBookingTransactionalInput,
  type CreateActivityLogInput,
  type CreateBookingTransactionalInput,
  type CreateEventInput,
  type CreateUserInput,
  type EventRecord,
  type EventSearchFilters,
  type IActivityLogRepository,
  type IBookingRepository,
  type IEventRepository,
  type IUserRepository,
  type UpdateEventInput,
  type UserRecord,
} from '../../repositories/types';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';

export class InMemoryUserRepository implements IUserRepository {
  private readonly items: UserRecord[] = [];

  async findByEmail(email: string): Promise<UserRecord | null> {
    const normalized = email.toLowerCase();
    return this.items.find((user) => user.email === normalized) ?? null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    return this.items.find((user) => user.id === id) ?? null;
  }

  async create(input: CreateUserInput): Promise<UserRecord> {
    const record: UserRecord = {
      id: randomUUID(),
      name: input.name,
      email: input.email.toLowerCase(),
      passwordHash: input.passwordHash,
      role: input.role ?? 'USER',
      createdAt: new Date(),
    };
    this.items.push(record);
    return { ...record };
  }

  async updatePassword(id: string, passwordHash: string): Promise<boolean> {
    const index = this.items.findIndex((user) => user.id === id);
    if (index === -1) return false;
    this.items[index] = { ...this.items[index], passwordHash };
    return true;
  }

  clear(): void {
    this.items.length = 0;
  }
}

export class InMemoryEventRepository implements IEventRepository {
  private readonly items: EventRecord[] = [];
  private readonly bookedEventIds = new Set<string>();

  async create(input: CreateEventInput): Promise<EventRecord> {
    const record: EventRecord = {
      id: randomUUID(),
      eventCode: input.eventCode,
      name: input.name,
      description: input.description ?? null,
      venue: input.venue,
      category: input.category,
      eventDate: new Date(input.eventDate),
      ticketPrice: input.ticketPrice,
      availableSeats: input.availableSeats,
      isFeatured: input.isFeatured ?? false,
      createdAt: new Date(),
    };
    this.items.push(record);
    return { ...record };
  }

  async findById(id: string): Promise<EventRecord | null> {
    const found = this.items.find((event) => event.id === id);
    return found ? { ...found } : null;
  }

  async findByEventCode(eventCode: string): Promise<EventRecord | null> {
    const found = this.items.find((event) => event.eventCode === eventCode);
    return found ? { ...found } : null;
  }

  async findUpcoming(referenceDate: Date = new Date()): Promise<EventRecord[]> {
    return this.items
      .filter((event) => event.eventDate.getTime() >= referenceDate.getTime())
      .sort((a, b) => a.eventDate.getTime() - b.eventDate.getTime())
      .map((event) => ({ ...event }));
  }

  async findAll(): Promise<EventRecord[]> {
    return [...this.items]
      .sort((a, b) => a.eventDate.getTime() - b.eventDate.getTime())
      .map((event) => ({ ...event }));
  }

  async search(filters: EventSearchFilters): Promise<EventRecord[]> {
    return this.items
      .filter((event) => {
        if (filters.name && !event.name.toLowerCase().includes(filters.name.toLowerCase())) {
          return false;
        }
        if (filters.venue && !event.venue.toLowerCase().includes(filters.venue.toLowerCase())) {
          return false;
        }
        if (
          filters.category &&
          !event.category.toLowerCase().includes(filters.category.toLowerCase())
        ) {
          return false;
        }
        if (filters.startDate && event.eventDate.getTime() < filters.startDate.getTime()) {
          return false;
        }
        if (filters.endDate && event.eventDate.getTime() > filters.endDate.getTime()) {
          return false;
        }
        if (filters.minPrice !== undefined && event.ticketPrice < filters.minPrice) {
          return false;
        }
        if (filters.maxPrice !== undefined && event.ticketPrice > filters.maxPrice) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.eventDate.getTime() - b.eventDate.getTime())
      .map((event) => ({ ...event }));
  }

  async update(id: string, input: UpdateEventInput): Promise<EventRecord | null> {
    const index = this.items.findIndex((event) => event.id === id);
    if (index === -1) return null;

    const current = this.items[index];
    const updated: EventRecord = {
      ...current,
      ...input,
      description:
        input.description !== undefined ? input.description : current.description,
      isFeatured: input.isFeatured !== undefined ? input.isFeatured : current.isFeatured,
      eventDate: input.eventDate ? new Date(input.eventDate) : current.eventDate,
    };
    this.items[index] = updated;
    return { ...updated };
  }

  async hasBookings(eventId: string): Promise<boolean> {
    return this.bookedEventIds.has(eventId);
  }

  markEventAsBooked(eventId: string): void {
    this.bookedEventIds.add(eventId);
  }

  async delete(id: string): Promise<boolean> {
    const index = this.items.findIndex((event) => event.id === id);
    if (index === -1) return false;
    this.items.splice(index, 1);
    return true;
  }

  async addSeats(id: string, quantity: number): Promise<EventRecord | null> {
    const index = this.items.findIndex((event) => event.id === id);
    if (index === -1) return null;
    this.items[index] = {
      ...this.items[index],
      availableSeats: this.items[index].availableSeats + quantity,
    };
    return { ...this.items[index] };
  }

  clear(): void {
    this.items.length = 0;
    this.bookedEventIds.clear();
  }
}

export class InMemoryBookingRepository implements IBookingRepository {
  private readonly items: BookingRecord[] = [];

  constructor(private readonly eventRepository: InMemoryEventRepository) {}

  async createBookingTransactional(
    input: CreateBookingTransactionalInput,
  ): Promise<BookingRecord> {
    const now = input.now ?? new Date();
    const event = await this.eventRepository.findById(input.eventId);

    if (!event) {
      throw new NotFoundError('Event not found');
    }
    if (event.eventDate.getTime() <= now.getTime()) {
      throw new BadRequestError('Cannot book tickets for a past event');
    }

    const existingActive = this.items.find(
      (booking) =>
        booking.userId === input.userId &&
        booking.eventId === input.eventId &&
        booking.status === 'CONFIRMED',
    );
    if (existingActive) {
      throw new ConflictError('You already have an active booking for this event');
    }

    if (event.availableSeats === 0) {
      throw new ConflictError('Event is sold out');
    }
    if (event.availableSeats < input.tickets) {
      throw new ConflictError('Not enough available seats for the requested ticket quantity');
    }

    const updated = await this.eventRepository.update(event.id, {
      availableSeats: event.availableSeats - input.tickets,
    });
    if (!updated) {
      throw new NotFoundError('Event not found');
    }

    this.eventRepository.markEventAsBooked(event.id);

    const record: BookingRecord = {
      id: randomUUID(),
      userId: input.userId,
      eventId: input.eventId,
      tickets: input.tickets,
      totalPrice: Number((event.ticketPrice * input.tickets).toFixed(2)),
      bookingDate: new Date(),
      status: 'CONFIRMED',
    };
    this.items.push(record);
    return { ...record };
  }

  async cancelBookingTransactional(
    input: CancelBookingTransactionalInput,
  ): Promise<BookingRecord> {
    const now = input.now ?? new Date();
    const index = this.items.findIndex((booking) => booking.id === input.bookingId);
    if (index === -1) {
      throw new NotFoundError('Booking not found');
    }

    const existing = this.items[index];
    if (existing.userId !== input.userId) {
      throw new ForbiddenError('You can only cancel your own bookings');
    }
    if (existing.status === 'CANCELLED') {
      throw new ConflictError('Booking is already cancelled');
    }

    const event = await this.eventRepository.findById(existing.eventId);
    if (!event) {
      throw new NotFoundError('Associated event not found');
    }
    if (event.eventDate.getTime() <= now.getTime()) {
      throw new BadRequestError('Cannot cancel booking for a past event');
    }

    const updated: BookingRecord = {
      ...existing,
      status: 'CANCELLED',
    };
    this.items[index] = updated;
    await this.eventRepository.addSeats(existing.eventId, existing.tickets);
    return { ...updated };
  }

  async findById(id: string): Promise<BookingRecord | null> {
    const found = this.items.find((booking) => booking.id === id);
    return found ? { ...found } : null;
  }

  async findByUserId(userId: string): Promise<BookingWithEventRecord[]> {
    const matching = this.items
      .filter((booking) => booking.userId === userId)
      .sort((a, b) => b.bookingDate.getTime() - a.bookingDate.getTime());

    const results: BookingWithEventRecord[] = [];
    for (const booking of matching) {
      const event = await this.eventRepository.findById(booking.eventId);
      if (!event) continue;
      results.push({
        ...booking,
        event: {
          id: event.id,
          eventCode: event.eventCode,
          name: event.name,
          venue: event.venue,
          category: event.category,
          eventDate: event.eventDate,
          ticketPrice: event.ticketPrice,
        },
      });
    }
    return results;
  }

  async getConfirmedTicketsCount(eventId: string): Promise<number> {
    return this.items
      .filter((b) => b.eventId === eventId && b.status === 'CONFIRMED')
      .reduce((sum, b) => sum + b.tickets, 0);
  }

  async getSystemSummary(): Promise<BookingSystemSummary> {
    let confirmedBookings = 0;
    let cancelledBookings = 0;
    let totalTicketsBooked = 0;
    const confirmedTicketsByEvent: Record<string, number> = {};

    for (const booking of this.items) {
      if (booking.status === 'CONFIRMED') {
        confirmedBookings += 1;
        totalTicketsBooked += booking.tickets;
        confirmedTicketsByEvent[booking.eventId] =
          (confirmedTicketsByEvent[booking.eventId] ?? 0) + booking.tickets;
      } else {
        cancelledBookings += 1;
      }
    }

    return {
      totalBookings: this.items.length,
      confirmedBookings,
      cancelledBookings,
      totalTicketsBooked,
      confirmedTicketsByEvent,
    };
  }

  clear(): void {
    this.items.length = 0;
  }
}

export class InMemoryActivityLogRepository implements IActivityLogRepository {
  private readonly items: ActivityLogRecord[] = [];

  async record(input: CreateActivityLogInput): Promise<ActivityLogRecord> {
    const entry: ActivityLogRecord = {
      id: randomUUID(),
      actionType: input.actionType,
      actorId: input.actorId ?? null,
      eventId: input.eventId ?? null,
      bookingId: input.bookingId ?? null,
      summary: input.summary,
      createdAt: new Date(),
    };
    this.items.push(entry);
    return { ...entry };
  }

  async findRecent(limit = 25): Promise<ActivityLogRecord[]> {
    return [...this.items]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit)
      .map((item) => ({ ...item }));
  }

  clear(): void {
    this.items.length = 0;
  }
}
