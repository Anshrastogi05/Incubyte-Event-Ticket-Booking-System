import cors from 'cors';
import express, { type Express } from 'express';
import { env } from './config/env';
import { BookingController } from './controllers/bookingController';
import { getDb } from './db';
import { errorHandler } from './middleware/errorHandler';
import { createRateLimiter, securityHeaders } from './middleware/securityMiddleware';
import {
  MemoryActivityLogRepository,
  PgActivityLogRepository,
} from './repositories/activityLogRepository';
import { PgBookingRepository } from './repositories/bookingRepository';
import { PgEventRepository } from './repositories/eventRepository';
import {
  type IActivityLogRepository,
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
  activityLogRepository?: IActivityLogRepository;
  enableRateLimit?: boolean;
  authRateLimitMax?: number;
  apiRateLimitMax?: number;
  corsOrigin?: string;
}

function parseCorsOrigins(rawOrigin: string): string[] {
  return rawOrigin
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export function createApp(deps: AppDependencies = {}): Express {
  const app = express();
  const isTestRuntime = env.NODE_ENV === 'test' || process.env.VITEST === 'true';
  const rateLimitEnabled = deps.enableRateLimit ?? !isTestRuntime;
  const allowedOrigins = parseCorsOrigins(deps.corsOrigin ?? env.CORS_ORIGIN);

  if (env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalized = origin.replace(/\/+$/, '');
        callback(null, allowedOrigins.includes(normalized));
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(
    '/api',
    createRateLimiter({
      windowMs: 15 * 60 * 1000,
      maxRequests: deps.apiRateLimitMax ?? 300,
      enabled: rateLimitEnabled,
    }),
  );
  app.use(
    '/api/auth',
    createRateLimiter({
      windowMs: 15 * 60 * 1000,
      maxRequests: deps.authRateLimitMax ?? 30,
      enabled: rateLimitEnabled,
    }),
  );

  const usingCustomRepos = Boolean(
    deps.userRepository || deps.eventRepository || deps.bookingRepository,
  );
  const userRepository = deps.userRepository ?? new PgUserRepository(getDb());
  const eventRepository = deps.eventRepository ?? new PgEventRepository(getDb());
  const bookingRepository = deps.bookingRepository ?? new PgBookingRepository(getDb());
  const activityLogRepository =
    deps.activityLogRepository ??
    (usingCustomRepos ? new MemoryActivityLogRepository() : new PgActivityLogRepository(getDb()));

  const authService = new AuthService(userRepository);
  const eventService = new EventService(eventRepository, bookingRepository, activityLogRepository);
  const bookingService = new BookingService(
    bookingRepository,
    activityLogRepository,
    eventRepository,
  );
  const adminService = new AdminService(eventRepository, bookingRepository, activityLogRepository);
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
