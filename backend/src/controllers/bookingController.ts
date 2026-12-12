import { type NextFunction, type Request, type Response } from 'express';
import { type BookingService } from '../services/bookingService';
import { UnauthorizedError } from '../utils/errors';
import { bookEventSchema, bookingIdParamSchema } from '../validators/bookingValidators';
import { eventIdParamSchema } from '../validators/eventValidators';

export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  book = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication is required');
      }
      const { id: eventId } = eventIdParamSchema.parse(req.params);
      const { tickets } = bookEventSchema.parse(req.body);
      const booking = await this.bookingService.bookTickets(req.user.userId, eventId, tickets);
      res.status(201).json({ booking });
    } catch (error) {
      next(error);
    }
  };

  listMyBookings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication is required');
      }
      const bookings = await this.bookingService.getUserBookings(req.user.userId);
      res.status(200).json({ bookings });
    } catch (error) {
      next(error);
    }
  };

  cancel = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication is required');
      }
      const { id: bookingId } = bookingIdParamSchema.parse(req.params);
      const booking = await this.bookingService.cancelBooking(req.user.userId, bookingId);
      res.status(200).json({ booking });
    } catch (error) {
      next(error);
    }
  };
}
