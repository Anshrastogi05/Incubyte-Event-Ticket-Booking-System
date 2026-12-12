import { randomUUID } from 'node:crypto';
import {
  type CreateEventInput,
  type CreateUserInput,
  type EventRecord,
  type EventSearchFilters,
  type IEventRepository,
  type IUserRepository,
  type UpdateEventInput,
  type UserRecord,
} from '../../repositories/types';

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
      venue: input.venue,
      category: input.category,
      eventDate: new Date(input.eventDate),
      ticketPrice: input.ticketPrice,
      availableSeats: input.availableSeats,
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
