import { Router } from 'express';
import { type BookingController } from '../controllers/bookingController';
import { EventController } from '../controllers/eventController';
import { authenticate, requireRole } from '../middleware/authMiddleware';
import { type EventService } from '../services/eventService';

export function createEventRouter(
  eventService: EventService,
  bookingController?: BookingController,
): Router {
  const router = Router();
  const controller = new EventController(eventService);

  router.get('/', controller.listUpcoming);
  router.get('/search', controller.search);
  router.post('/', authenticate, requireRole('ADMIN'), controller.create);
  router.put('/:id', authenticate, requireRole('ADMIN'), controller.update);
  router.delete('/:id', authenticate, requireRole('ADMIN'), controller.remove);
  router.post('/:id/add-seats', authenticate, requireRole('ADMIN'), controller.addSeats);

  if (bookingController) {
    router.post('/:id/book', authenticate, bookingController.book);
  }

  return router;
}
