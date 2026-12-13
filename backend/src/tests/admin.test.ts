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

  it('computes accurate metrics, occupancy, totalSeats, and real recentActivity from events and bookings', async () => {
    const secondBuyer = await userRepository.create({
      name: 'Second Buyer',
      email: 'buyer2@example.com',
      passwordHash: 'hashed',
      role: 'USER',
    });

    const now = Date.now();
    const upcomingOne = await eventRepository.create({
      eventCode: 'ADM-001',
      name: 'Cloud Native Conf',
      description: 'Cloud engineering tracks and workshops.',
      venue: 'Hall 1',
      category: 'Technology',
      eventDate: new Date(now + 5 * 86400_000),
      ticketPrice: 120,
      availableSeats: 10,
      isFeatured: true,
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

    await request(app)
      .post(`/api/events/${upcomingOne.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 3 });

    const secondToken = signAuthToken({
      userId: secondBuyer.id,
      email: secondBuyer.email,
      role: 'USER',
    });
    const cancelTarget = await request(app)
      .post(`/api/events/${upcomingOne.id}/book`)
      .set('Authorization', `Bearer ${secondToken}`)
      .send({ tickets: 2 });
    await request(app)
      .post(`/api/bookings/${cancelTarget.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${secondToken}`);

    await request(app)
      .post(`/api/events/${upcomingTwo.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 4 });

    await request(app)
      .put(`/api/events/${upcomingOne.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ venue: 'Hall 1 Updated', totalSeats: 12 });

    await request(app)
      .post(`/api/events/${upcomingOne.id}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ quantity: 5 });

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
      description: 'Cloud engineering tracks and workshops.',
      isFeatured: true,
      availableSeats: 14, // totalSeats became 12 -> available 9, +5 added = 14
      bookedSeats: 3,
      confirmedTickets: 3,
      totalSeats: 17,
      occupancyPercentage: 18,
    });
    expect(byCode['ADM-002']).toMatchObject({
      availableSeats: 0,
      bookedSeats: 4,
      confirmedTickets: 4,
      totalSeats: 4,
      occupancyPercentage: 100,
    });
    expect(byCode['ADM-PAST']).toMatchObject({
      availableSeats: 30,
      bookedSeats: 0,
      confirmedTickets: 0,
      totalSeats: 30,
      occupancyPercentage: 0,
    });

    const actionTypes = res.body.recentActivity.map(
      (a: { actionType: string }) => a.actionType,
    );
    expect(actionTypes).toContain('BOOKING_CREATED');
    expect(actionTypes).toContain('BOOKING_CANCELLED');
    expect(actionTypes).toContain('EVENT_UPDATED');
    expect(actionTypes).toContain('SEATS_ADDED');
    expect(pastEvent.id).toBe(byCode['ADM-PAST'].id);
    expect(randomUUID()).toBeTruthy();
  });
});

const hasTestDb = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!hasTestDb)('Task 5.1 — Admin Overview PostgreSQL Integration', () => {
  it('queries real PostgreSQL tables via PgEventRepository and PgBookingRepository', async () => {
    const { closeDb, getDb } = await import('../db');
    const { activityLogs, bookings, events, users } = await import('../db/schema');
    const { PgActivityLogRepository } = await import('../repositories/activityLogRepository');
    const { PgBookingRepository } = await import('../repositories/bookingRepository');
    const { PgEventRepository } = await import('../repositories/eventRepository');
    const { PgUserRepository } = await import('../repositories/userRepository');
    const { eq, sql } = await import('drizzle-orm');

    const db = getDb(process.env.TEST_DATABASE_URL);
    await db.execute(sql`DELETE FROM activity_logs`);
    await db.execute(sql`DELETE FROM bookings`);
    await db.execute(sql`DELETE FROM events`);
    await db.execute(sql`DELETE FROM users`);

    try {
      const userRepo = new PgUserRepository(db);
      const eventRepo = new PgEventRepository(db);
      const bookingRepo = new PgBookingRepository(db);
      const activityRepo = new PgActivityLogRepository(db);
      const app = createApp({
        userRepository: userRepo,
        eventRepository: eventRepo,
        bookingRepository: bookingRepo,
        activityLogRepository: activityRepo,
      });

      const buyer = await userRepo.create({
        name: 'PG Buyer',
        email: 'pg-buyer@example.com',
        passwordHash: 'hash',
        role: 'USER',
      });
      const buyer2 = await userRepo.create({
        name: 'PG Buyer Two',
        email: 'pg-buyer2@example.com',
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
      const buyerToken = signAuthToken({
        userId: buyer.id,
        email: buyer.email,
        role: 'USER',
      });
      const buyer2Token = signAuthToken({
        userId: buyer2.id,
        email: buyer2.email,
        role: 'USER',
      });

      const createRes = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: 'PG-ADM-1',
          name: 'PG Live Summit',
          description: 'PostgreSQL integration summit.',
          venue: 'Hall PG',
          category: 'Tech',
          eventDate: new Date(Date.now() + 3 * 86400_000).toISOString(),
          ticketPrice: 99.5,
          availableSeats: 15,
          isFeatured: false,
        });
      expect(createRes.status).toBe(201);
      const ev = createRes.body.event as { id: string };

      const [persistedInPostgres] = await db
        .select()
        .from(events)
        .where(eq(events.id, ev.id));
      expect(persistedInPostgres).toMatchObject({
        eventCode: 'PG-ADM-1',
        name: 'PG Live Summit',
        availableSeats: 15,
      });
      await request(app)
        .post(`/api/events/${ev.id}/book`)
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({ tickets: 5 });

      const b2Res = await request(app)
        .post(`/api/events/${ev.id}/book`)
        .set('Authorization', `Bearer ${buyer2Token}`)
        .send({ tickets: 2 });
      await request(app)
        .post(`/api/bookings/${b2Res.body.booking.id}/cancel`)
        .set('Authorization', `Bearer ${buyer2Token}`);

      await request(app)
        .put(`/api/events/${ev.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isFeatured: true });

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
        bookedSeats: 5,
        confirmedTickets: 5,
        totalSeats: 15,
        isFeatured: true,
      });
      expect(res.body.recentActivity.length).toBeGreaterThanOrEqual(3);
    } finally {
      await db.delete(activityLogs);
      await db.delete(bookings);
      await db.delete(events);
      await db.delete(users);
      await closeDb();
    }
  });
});
