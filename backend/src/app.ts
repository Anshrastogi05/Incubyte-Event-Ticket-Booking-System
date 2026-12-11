import cors from 'cors';
import express, { type Express } from 'express';
import { env } from './config/env';
import { getDb } from './db';
import { errorHandler } from './middleware/errorHandler';
import { PgEventRepository } from './repositories/eventRepository';
import { type IEventRepository, type IUserRepository } from './repositories/types';
import { PgUserRepository } from './repositories/userRepository';
import { createAuthRouter } from './routes/authRoutes';
import { createEventRouter } from './routes/eventRoutes';
import { AuthService } from './services/authService';
import { EventService } from './services/eventService';

export interface AppDependencies {
  userRepository?: IUserRepository;
  eventRepository?: IEventRepository;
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

  const authService = new AuthService(userRepository);
  const eventService = new EventService(eventRepository);

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'event-ticket-booking-api' });
  });

  app.use('/api/auth', createAuthRouter(authService));
  app.use('/api/events', createEventRouter(eventService));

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
