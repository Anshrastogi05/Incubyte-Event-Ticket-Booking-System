import { Router } from 'express';
import { EventController } from '../controllers/eventController';
import { authenticate, requireRole } from '../middleware/authMiddleware';
import { type EventService } from '../services/eventService';

export function createEventRouter(eventService: EventService): Router {
  const router = Router();
  const controller = new EventController(eventService);

  router.use(authenticate);

  router.get('/', controller.listUpcoming);
  router.get('/search', controller.search);
  router.post('/', requireRole('ADMIN'), controller.create);
  router.put('/:id', requireRole('ADMIN'), controller.update);
  router.delete('/:id', requireRole('ADMIN'), controller.remove);
  router.post('/:id/add-seats', requireRole('ADMIN'), controller.addSeats);

  return router;
}
