import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { createDbPool } from '../db';
import * as schema from '../db/schema';
import { PgActivityLogRepository } from '../repositories/activityLogRepository';
import { PgBookingRepository } from '../repositories/bookingRepository';
import { PgEventRepository } from '../repositories/eventRepository';
import { PgUserRepository } from '../repositories/userRepository';

const testDbUrl = process.env.TEST_DATABASE_URL;
const describeIfDb = testDbUrl ? describe : describe.skip;

function createServerApp(db: ReturnType<typeof drizzle<typeof schema>>) {
  return createApp({
    userRepository: new PgUserRepository(db),
    eventRepository: new PgEventRepository(db),
    bookingRepository: new PgBookingRepository(db),
    activityLogRepository: new PgActivityLogRepository(db),
  });
}

describeIfDb('Phase 4 — End-to-End PostgreSQL Persistence & Restart Verification', () => {
  const createdUserIds: string[] = [];
  const createdEventIds: string[] = [];

  beforeAll(() => {
    if (!testDbUrl) {
      throw new Error('TEST_DATABASE_URL must be configured');
    }
  });

  afterAll(async () => {
    if (!testDbUrl) return;
    const cleanupPool = createDbPool(testDbUrl);
    const db = drizzle(cleanupPool, { schema });
    try {
      for (const eventId of createdEventIds) {
        await db.delete(schema.activityLogs).where(eq(schema.activityLogs.eventId, eventId));
        await db.delete(schema.bookings).where(eq(schema.bookings.eventId, eventId));
        await db.delete(schema.events).where(eq(schema.events.id, eventId));
      }
      for (const userId of createdUserIds) {
        await db.delete(schema.activityLogs).where(eq(schema.activityLogs.actorId, userId));
        await db.delete(schema.bookings).where(eq(schema.bookings.userId, userId));
        await db.delete(schema.users).where(eq(schema.users.id, userId));
      }
    } finally {
      await cleanupPool.end();
    }
  });

  it('persists admin events, edits, bookings, cancellations, and activity across backend restarts in PostgreSQL', async () => {
    if (!testDbUrl) return;

    const suffix = randomUUID().slice(0, 8);
    const poolOne = createDbPool(testDbUrl);
    const dbOne = drizzle(poolOne, { schema });
    const appOne = createServerApp(dbOne);

    const adminEmail = `e2e-admin-${suffix}@example.com`;
    const adminPassword = 'Admin!Password123';
    const [adminUser] = await dbOne
      .insert(schema.users)
      .values({
        name: 'E2E Admin',
        email: adminEmail,
        passwordHash: await bcrypt.hash(adminPassword, 10),
        role: 'ADMIN',
      })
      .returning();
    createdUserIds.push(adminUser.id);

    // 1. Admin logs in via API and creates a featured event
    const adminLoginRes = await request(appOne)
      .post('/api/auth/login')
      .send({ email: adminEmail, password: adminPassword });
    expect(adminLoginRes.status).toBe(200);
    const adminToken = adminLoginRes.body.token as string;

    const createEventRes = await request(appOne)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: `E2E-${suffix}`,
        name: `E2E Summit ${suffix}`,
        description: 'Full-stack persistence check',
        venue: 'Hall PG-1, Bengaluru',
        category: 'Technology',
        eventDate: new Date(Date.now() + 14 * 86400_000).toISOString(),
        ticketPrice: 200,
        availableSeats: 10,
        isFeatured: true,
      });
    expect(createEventRes.status).toBe(201);
    const bookedEventId = createEventRes.body.event.id as string;
    createdEventIds.push(bookedEventId);

    // Admin adds 5 seats and creates a second disposable event
    const addSeatsRes = await request(appOne)
      .post(`/api/events/${bookedEventId}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ quantity: 5 });
    expect(addSeatsRes.status).toBe(200);
    expect(addSeatsRes.body.event.availableSeats).toBe(15);

    const disposableRes = await request(appOne)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: `E2E-DEL-${suffix}`,
        name: `Disposable Event ${suffix}`,
        venue: 'Hall D',
        category: 'Community',
        eventDate: new Date(Date.now() + 20 * 86400_000).toISOString(),
        ticketPrice: 50,
        availableSeats: 20,
      });
    expect(disposableRes.status).toBe(201);
    const disposableEventId = disposableRes.body.event.id as string;
    createdEventIds.push(disposableEventId);

    // 2. Normal user registers, logs in, searches, books 3 tickets, is blocked from duplicate booking, cancels, and rebooks 2 tickets
    const userEmail = `e2e-user-${suffix}@example.com`;
    const userPassword = 'User!Password123';
    const registerRes = await request(appOne).post('/api/auth/register').send({
      name: 'E2E Buyer',
      email: userEmail,
      password: userPassword,
    });
    expect(registerRes.status).toBe(201);
    createdUserIds.push(registerRes.body.user.id as string);
    const userToken = registerRes.body.token as string;

    const searchRes = await request(appOne)
      .get('/api/events/search')
      .query({ name: `E2E Summit ${suffix}` });
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.events).toHaveLength(1);

    const bookRes = await request(appOne)
      .post(`/api/events/${bookedEventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 3 });
    expect(bookRes.status).toBe(201);

    const dupRes = await request(appOne)
      .post(`/api/events/${bookedEventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 });
    expect(dupRes.status).toBe(409);

    const cancelRes = await request(appOne)
      .post(`/api/bookings/${bookRes.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(cancelRes.status).toBe(200);

    const rebookRes = await request(appOne)
      .post(`/api/events/${bookedEventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 2 });
    expect(rebookRes.status).toBe(201);

    // Admin can delete unbooked disposable event, but cannot delete booked event
    const delDisposableRes = await request(appOne)
      .delete(`/api/events/${disposableEventId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delDisposableRes.status).toBe(200);

    const delBookedRes = await request(appOne)
      .delete(`/api/events/${bookedEventId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delBookedRes.status).toBe(409);

    // 3. Tear down poolOne and boot a brand new pool & Express app to simulate backend restart
    await poolOne.end();

    const poolTwo = createDbPool(testDbUrl);
    const dbTwo = drizzle(poolTwo, { schema });
    const appTwo = createServerApp(dbTwo);

    try {
      const overviewAfterRestart = await request(appTwo)
        .get('/api/admin/overview')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(overviewAfterRestart.status).toBe(200);

      const persistedEvent = (overviewAfterRestart.body.events as Array<{
        id: string;
        availableSeats: number;
        bookedSeats: number;
        totalSeats: number;
        isFeatured: boolean;
      }>).find((e) => e.id === bookedEventId);

      expect(persistedEvent).toMatchObject({
        id: bookedEventId,
        availableSeats: 13,
        bookedSeats: 2,
        totalSeats: 15,
        isFeatured: true,
      });

      const myBookingsAfterRestart = await request(appTwo)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${userToken}`);
      expect(myBookingsAfterRestart.status).toBe(200);
      expect(myBookingsAfterRestart.body.bookings).toHaveLength(2);
      expect(
        (myBookingsAfterRestart.body.bookings as Array<{ status: string }>).filter(
          (b) => b.status === 'CONFIRMED',
        ),
      ).toHaveLength(1);
    } finally {
      await poolTwo.end();
    }
  });
});
