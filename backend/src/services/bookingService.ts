import {
  type BookingRecord,
  type BookingWithEventRecord,
  type IActivityLogRepository,
  type IBookingRepository,
  type IEventRepository,
} from '../repositories/types';
import { BadRequestError } from '../utils/errors';

export class BookingService {
  constructor(
    private readonly bookingRepository: IBookingRepository,
    private readonly activityLogRepository?: IActivityLogRepository,
    private readonly eventRepository?: IEventRepository,
  ) {}

  async bookTickets(userId: string, eventId: string, tickets: number): Promise<BookingRecord> {
    if (!Number.isInteger(tickets) || tickets <= 0) {
      throw new BadRequestError('Ticket quantity must be a positive integer');
    }

    const booking = await this.bookingRepository.createBookingTransactional({
      userId,
      eventId,
      tickets,
    });

    if (this.activityLogRepository) {
      const event = this.eventRepository ? await this.eventRepository.findById(eventId) : null;
      const eventLabel = event ? `"${event.name}"` : `event ${eventId}`;
      await this.activityLogRepository.record({
        actionType: 'BOOKING_CREATED',
        actorId: userId,
        eventId,
        bookingId: booking.id,
        summary: `Booked ${booking.tickets} ${booking.tickets === 1 ? 'ticket' : 'tickets'} for ${eventLabel}.`,
      });
    }

    return booking;
  }

  async getUserBookings(userId: string): Promise<BookingWithEventRecord[]> {
    return this.bookingRepository.findByUserId(userId);
  }

  async cancelBooking(userId: string, bookingId: string): Promise<BookingRecord> {
    const cancelled = await this.bookingRepository.cancelBookingTransactional({
      bookingId,
      userId,
    });

    if (this.activityLogRepository) {
      const event = this.eventRepository
        ? await this.eventRepository.findById(cancelled.eventId)
        : null;
      const eventLabel = event ? `"${event.name}"` : `event ${cancelled.eventId}`;
      await this.activityLogRepository.record({
        actionType: 'BOOKING_CANCELLED',
        actorId: userId,
        eventId: cancelled.eventId,
        bookingId: cancelled.id,
        summary: `Cancelled booking (${cancelled.tickets} ${cancelled.tickets === 1 ? 'ticket' : 'tickets'}) for ${eventLabel}.`,
      });
    }

    return cancelled;
  }
}
