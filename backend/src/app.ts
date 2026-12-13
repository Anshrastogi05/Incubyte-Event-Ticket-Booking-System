import cors from 'cors';
import express, { type Express } from 'express';
import { env } from './config/env';
import { BookingController } from './controllers/bookingController';
import { getDb } from './db';
import { errorHandler } from './middleware/errorHandler';
import { PgBookingRepository } from './repositories/bookingRepository';
import { PgEventRepository } from './repositories/eventRepository';
import {
  type IBookingRepository,
  type IEventRepository,
  type IUserRepository,
} from './repositories/types';
import { PgUserRepository } from './repositories/userRepository';
import { createAdminRouter } from './routes/adminRoutes';
import { createAuthRouter } from './routes/authRoutes';
import { createBookingRouter } from './routes/bookingRoutes';
import { createEventRouter } from './routes/eventRoutes';
import { AdminService } from './services/adminService';
import { AuthService } from './services/authService';
import { BookingService } from './services/bookingService';
import { EventService } from './services/eventService';

export interface AppDependencies {
  userRepository?: IUserRepository;
  eventRepository?: IEventRepository;
  bookingRepository?: IBookingRepository;
}

export function createApp(deps: AppDependencies = {}): Express {
  const app = express();

  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true,
    }),
  );
  app.use(express.json());

  const userRepository = deps.userRepository ?? new PgUserRepository(getDb());
  const eventRepository = deps.eventRepository ?? new PgEventRepository(getDb());
  const bookingRepository = deps.bookingRepository ?? new PgBookingRepository(getDb());

  const authService = new AuthService(userRepository);
  const eventService = new EventService(eventRepository);
  const bookingService = new BookingService(bookingRepository);
  const adminService = new AdminService(eventRepository, bookingRepository);
  const bookingController = new BookingController(bookingService);

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'event-ticket-booking-api' });
  });

  app.use('/api/auth', createAuthRouter(authService));
  app.use('/api/events', createEventRouter(eventService, bookingController));
  app.use('/api/bookings', createBookingRouter(bookingController));
  app.use('/api/admin', createAdminRouter(adminService));

  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
      },
    });
  });

  app.use(errorHandler);

  return app;
}
