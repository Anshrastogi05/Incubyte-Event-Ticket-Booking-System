import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { signAuthToken } from '../utils/jwt';
import {
  InMemoryBookingRepository,
  InMemoryEventRepository,
  InMemoryUserRepository,
} from './helpers/inMemoryRepositories';

describe('Task 5.1 — Admin Overview API (GET /api/admin/overview)', () => {
  let userRepository: InMemoryUserRepository;
  let eventRepository: InMemoryEventRepository;
  let bookingRepository: InMemoryBookingRepository;
  let app: ReturnType<typeof createApp>;
  let userId: string;
  let userToken: string;
  let adminToken: string;

  beforeEach(async () => {
    userRepository = new InMemoryUserRepository();
    eventRepository = new InMemoryEventRepository();
    bookingRepository = new InMemoryBookingRepository(eventRepository);
    app = createApp({ userRepository, eventRepository, bookingRepository });

    const buyer = await userRepository.create({
      name: 'Regular Buyer',
      email: 'buyer@example.com',
      passwordHash: 'hashed',
      role: 'USER',
    });
    userId = buyer.id;
    userToken = signAuthToken({ userId: buyer.id, email: buyer.email, role: 'USER' });

    const admin = await userRepository.create({
      name: 'Platform Admin',
      email: 'admin@example.com',
      passwordHash: 'hashed',
      role: 'ADMIN',
    });
    adminToken = signAuthToken({ userId: admin.id, email: admin.email, role: 'ADMIN' });
  });

  it('rejects unauthenticated requests with 401 and USER requests with 403', async () => {
    const unauth = await request(app).get('/api/admin/overview');
    expect(unauth.status).toBe(401);

    const forbidden = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${userToken}`);
    expect(forbidden.status).toBe(403);
  });

  it('computes accurate metrics and per-event totalSeats from events and bookings', async () => {
    const now = Date.now();
    const upcomingOne = await eventRepository.create({
      eventCode: 'ADM-001',
      name: 'Cloud Native Conf',
      venue: 'Hall 1',
      category: 'Technology',
      eventDate: new Date(now + 5 * 86400_000),
      ticketPrice: 120,
      availableSeats: 10,
    });
    const upcomingTwo = await eventRepository.create({
      eventCode: 'ADM-002',
      name: 'Acoustic Night',
      venue: 'Arena B',
      category: 'Music',
      eventDate: new Date(now + 10 * 86400_000),
      ticketPrice: 80,
      availableSeats: 4,
    });
    const pastEvent = await eventRepository.create({
      eventCode: 'ADM-PAST',
      name: 'Archive Meetup',
      venue: 'Room C',
      category: 'Community',
      eventDate: new Date(now - 5 * 86400_000),
      ticketPrice: 25,
      availableSeats: 30,
    });

    await bookingRepository.createBookingTransactional({
      userId,
      eventId: upcomingOne.id,
      tickets: 3,
    });
    const toCancel = await bookingRepository.createBookingTransactional({
      userId,
      eventId: upcomingOne.id,
      tickets: 2,
    });
    await bookingRepository.cancelBookingTransactional({
      bookingId: toCancel.id,
      userId,
    });

    await bookingRepository.createBookingTransactional({
      userId,
      eventId: upcomingTwo.id,
      tickets: 4,
    });

    const res = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.metrics).toEqual({
      totalEvents: 3,
      upcomingEvents: 2,
      totalBookings: 3,
      confirmedBookings: 2,
      cancelledBookings: 1,
      totalTicketsBooked: 7,
    });

    expect(res.body.events).toHaveLength(3);
    const byCode = Object.fromEntries(
      res.body.events.map((e: { eventCode: string }) => [e.eventCode, e]),
    );
    expect(byCode['ADM-001']).toMatchObject({
      availableSeats: 7,
      confirmedTickets: 3,
      totalSeats: 10,
    });
    expect(byCode['ADM-002']).toMatchObject({
      availableSeats: 0,
      confirmedTickets: 4,
      totalSeats: 4,
    });
    expect(byCode['ADM-PAST']).toMatchObject({
      availableSeats: 30,
      confirmedTickets: 0,
      totalSeats: 30,
    });
    expect(pastEvent.id).toBe(byCode['ADM-PAST'].id);
    expect(randomUUID()).toBeTruthy();
  });
});

const hasTestDb = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!hasTestDb)('Task 5.1 — Admin Overview PostgreSQL Integration', () => {
  it('queries real PostgreSQL tables via PgEventRepository and PgBookingRepository', async () => {
    const { closeDb, getDb } = await import('../db');
    const { bookings, events, users } = await import('../db/schema');
    const { PgBookingRepository } = await import('../repositories/bookingRepository');
    const { PgEventRepository } = await import('../repositories/eventRepository');
    const { PgUserRepository } = await import('../repositories/userRepository');
    const { sql } = await import('drizzle-orm');

    const db = getDb(process.env.TEST_DATABASE_URL);
    await db.execute(sql`DELETE FROM bookings`);
    await db.execute(sql`DELETE FROM events`);
    await db.execute(sql`DELETE FROM users`);

    try {
      const userRepo = new PgUserRepository(db);
      const eventRepo = new PgEventRepository(db);
      const bookingRepo = new PgBookingRepository(db);
      const app = createApp({
        userRepository: userRepo,
        eventRepository: eventRepo,
        bookingRepository: bookingRepo,
      });

      const buyer = await userRepo.create({
        name: 'PG Buyer',
        email: 'pg-buyer@example.com',
        passwordHash: 'hash',
        role: 'USER',
      });
      const admin = await userRepo.create({
        name: 'PG Admin',
        email: 'pg-admin@example.com',
        passwordHash: 'hash',
        role: 'ADMIN',
      });
      const adminToken = signAuthToken({
        userId: admin.id,
        email: admin.email,
        role: 'ADMIN',
      });

      const ev = await eventRepo.create({
        eventCode: 'PG-ADM-1',
        name: 'PG Live Summit',
        venue: 'Hall PG',
        category: 'Tech',
        eventDate: new Date(Date.now() + 3 * 86400_000),
        ticketPrice: 99.5,
        availableSeats: 15,
      });
      await bookingRepo.createBookingTransactional({
        userId: buyer.id,
        eventId: ev.id,
        tickets: 5,
      });
      const b2 = await bookingRepo.createBookingTransactional({
        userId: buyer.id,
        eventId: ev.id,
        tickets: 2,
      });
      await bookingRepo.cancelBookingTransactional({ bookingId: b2.id, userId: buyer.id });

      const res = await request(app)
        .get('/api/admin/overview')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.metrics).toEqual({
        totalEvents: 1,
        upcomingEvents: 1,
        totalBookings: 2,
        confirmedBookings: 1,
        cancelledBookings: 1,
        totalTicketsBooked: 5,
      });
      expect(res.body.events[0]).toMatchObject({
        eventCode: 'PG-ADM-1',
        availableSeats: 10,
        confirmedTickets: 5,
        totalSeats: 15,
      });
    } finally {
      await db.delete(bookings);
      await db.delete(events);
      await db.delete(users);
      await closeDb();
    }
  });
});
