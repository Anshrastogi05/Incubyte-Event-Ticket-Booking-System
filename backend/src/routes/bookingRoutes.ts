import { Router } from 'express';
import { type BookingController } from '../controllers/bookingController';
import { authenticate } from '../middleware/authMiddleware';

export function createBookingRouter(bookingController: BookingController): Router {
  const router = Router();

  router.use(authenticate);

  router.get('/me', bookingController.listMyBookings);
  router.post('/:id/cancel', bookingController.cancel);

  return router;
}
