import {
  type CreateEventInput,
  type EventRecord,
  type EventSearchFilters,
  type IEventRepository,
  type UpdateEventInput,
} from '../repositories/types';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors';

export class EventService {
  constructor(private readonly eventRepository: IEventRepository) {}

  async createEvent(input: CreateEventInput): Promise<EventRecord> {
    if (input.ticketPrice < 0) {
      throw new BadRequestError('Ticket price cannot be negative');
    }
    if (!Number.isInteger(input.availableSeats) || input.availableSeats < 0) {
      throw new BadRequestError('Available seats must be a non-negative integer');
    }
    if (Number.isNaN(input.eventDate.getTime()) || input.eventDate.getTime() <= Date.now()) {
      throw new BadRequestError('Event date must be a valid future date');
    }

    const existing = await this.eventRepository.findByEventCode(input.eventCode);
    if (existing) {
      throw new ConflictError(`Event with code "${input.eventCode}" already exists`);
    }

    return this.eventRepository.create(input);
  }

  async listUpcomingEvents(): Promise<EventRecord[]> {
    return this.eventRepository.findUpcoming(new Date());
  }

  async searchEvents(filters: EventSearchFilters): Promise<EventRecord[]> {
    if (
      filters.minPrice !== undefined &&
      filters.maxPrice !== undefined &&
      filters.minPrice > filters.maxPrice
    ) {
      throw new BadRequestError('minPrice cannot be greater than maxPrice');
    }
    if (
      filters.startDate !== undefined &&
      filters.endDate !== undefined &&
      filters.startDate.getTime() > filters.endDate.getTime()
    ) {
      throw new BadRequestError('startDate cannot be after endDate');
    }

    return this.eventRepository.search(filters);
  }

  async updateEvent(id: string, input: UpdateEventInput): Promise<EventRecord> {
    const existing = await this.eventRepository.findById(id);
    if (!existing) {
      throw new NotFoundError('Event not found');
    }

    if (input.eventCode && input.eventCode !== existing.eventCode) {
      const codeOwner = await this.eventRepository.findByEventCode(input.eventCode);
      if (codeOwner && codeOwner.id !== id) {
        throw new ConflictError(`Event with code "${input.eventCode}" already exists`);
      }
    }

    const updated = await this.eventRepository.update(id, input);
    if (!updated) {
      throw new NotFoundError('Event not found');
    }

    return updated;
  }

  async deleteEvent(id: string): Promise<void> {
    const existing = await this.eventRepository.findById(id);
    if (!existing) {
      throw new NotFoundError('Event not found');
    }

    const hasExistingBookings = await this.eventRepository.hasBookings(id);
    if (hasExistingBookings) {
      throw new ConflictError('Cannot delete event because existing bookings reference it');
    }

    const deleted = await this.eventRepository.delete(id);
    if (!deleted) {
      throw new NotFoundError('Event not found');
    }
  }

  async addSeats(id: string, quantity: number): Promise<EventRecord> {
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new BadRequestError('Seat quantity must be a positive integer');
    }

    const updated = await this.eventRepository.addSeats(id, quantity);
    if (!updated) {
      throw new NotFoundError('Event not found');
    }

    return updated;
  }
}
