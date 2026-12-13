import { type NextFunction, type Request, type Response } from 'express';
import { type EventService } from '../services/eventService';
import {
  addSeatsSchema,
  createEventSchema,
  eventIdParamSchema,
  searchEventsSchema,
  updateEventSchema,
} from '../validators/eventValidators';

export class EventController {
  constructor(private readonly eventService: EventService) {}

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const payload = createEventSchema.parse(req.body);
      const event = await this.eventService.createEvent(payload, req.user?.userId);
      res.status(201).json({ event });
    } catch (error) {
      next(error);
    }
  };

  listUpcoming = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const events = await this.eventService.listUpcomingEvents();
      res.status(200).json({ events });
    } catch (error) {
      next(error);
    }
  };

  search = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const filters = searchEventsSchema.parse(req.query);
      const events = await this.eventService.searchEvents(filters);
      res.status(200).json({ events });
    } catch (error) {
      next(error);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = eventIdParamSchema.parse(req.params);
      const payload = updateEventSchema.parse(req.body);
      const event = await this.eventService.updateEvent(id, payload, req.user?.userId);
      res.status(200).json({ event });
    } catch (error) {
      next(error);
    }
  };

  remove = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = eventIdParamSchema.parse(req.params);
      await this.eventService.deleteEvent(id);
      res.status(200).json({ message: 'Event deleted successfully' });
    } catch (error) {
      next(error);
    }
  };

  addSeats = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = eventIdParamSchema.parse(req.params);
      const { quantity } = addSeatsSchema.parse(req.body);
      const event = await this.eventService.addSeats(id, quantity, req.user?.userId);
      res.status(200).json({ event });
    } catch (error) {
      next(error);
    }
  };
}
