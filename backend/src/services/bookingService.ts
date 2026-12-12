import {
  type BookingRecord,
  type BookingWithEventRecord,
  type IBookingRepository,
} from '../repositories/types';
import { BadRequestError } from '../utils/errors';

export class BookingService {
  constructor(private readonly bookingRepository: IBookingRepository) {}

  async bookTickets(userId: string, eventId: string, tickets: number): Promise<BookingRecord> {
    if (!Number.isInteger(tickets) || tickets <= 0) {
      throw new BadRequestError('Ticket quantity must be a positive integer');
    }

    return this.bookingRepository.createBookingTransactional({
      userId,
      eventId,
      tickets,
    });
  }

  async getUserBookings(userId: string): Promise<BookingWithEventRecord[]> {
    return this.bookingRepository.findByUserId(userId);
  }

  async cancelBooking(userId: string, bookingId: string): Promise<BookingRecord> {
    return this.bookingRepository.cancelBookingTransactional({
      bookingId,
      userId,
    });
  }
}
