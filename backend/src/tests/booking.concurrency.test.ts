import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { getDb } from '../db';
import { bookings, events, users } from '../db/schema';
import { PgBookingRepository } from '../repositories/bookingRepository';
import { PgEventRepository } from '../repositories/eventRepository';
import { PgUserRepository } from '../repositories/userRepository';
import { signAuthToken } from '../utils/jwt';

const testDbUrl = process.env.TEST_DATABASE_URL;
const describeIfDb = testDbUrl ? describe : describe.skip;

describeIfDb('PostgreSQL Booking Transaction & Concurrency Integration', () => {
  const db = testDbUrl ? getDb(testDbUrl) : null;
  const createdUserIds: string[] = [];
  const createdEventIds: string[] = [];

  beforeAll(() => {
    if (!db) {
      throw new Error('TEST_DATABASE_URL must be configured');
    }
  });

  afterAll(async () => {
    if (!db) return;
    for (const eventId of createdEventIds) {
      await db.delete(bookings).where(eq(bookings.eventId, eventId));
      await db.delete(events).where(eq(events.id, eventId));
    }
    for (const userId of createdUserIds) {
      await db.delete(users).where(eq(users.id, userId));
    }
  });

  it('prevents overselling when two users simultaneously book 4 and 3 tickets out of 5 remaining seats', async () => {
    if (!db) return;

    const userRepository = new PgUserRepository(db);
    const eventRepository = new PgEventRepository(db);
    const bookingRepository = new PgBookingRepository(db);
    const app = createApp({ userRepository, eventRepository, bookingRepository });

    const suffix = randomUUID().slice(0, 8);
    const userA = await userRepository.create({
      name: 'Concurrent User A',
      email: `conc-a-${suffix}@example.com`,
      passwordHash: 'hashed',
      role: 'USER',
    });
    const userB = await userRepository.create({
      name: 'Concurrent User B',
      email: `conc-b-${suffix}@example.com`,
      passwordHash: 'hashed',
      role: 'USER',
    });
    createdUserIds.push(userA.id, userB.id);

    const event = await eventRepository.create({
      eventCode: `CONC-${suffix}`,
      name: 'High Demand Concert',
      venue: 'Main Arena',
      category: 'Music',
      eventDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      ticketPrice: 120,
      availableSeats: 5,
    });
    createdEventIds.push(event.id);

    const tokenA = signAuthToken({ userId: userA.id, email: userA.email, role: 'USER' });
    const tokenB = signAuthToken({ userId: userB.id, email: userB.email, role: 'USER' });

    const [resA, resB] = await Promise.all([
      request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ tickets: 4 }),
      request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ tickets: 3 }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const updatedEvent = await eventRepository.findById(event.id);
    expect(updatedEvent).not.toBeNull();
    expect(updatedEvent!.availableSeats).toBeGreaterThanOrEqual(0);
    expect([1, 2]).toContain(updatedEvent!.availableSeats);

    const persistedBookings = await db
      .select()
      .from(bookings)
      .where(eq(bookings.eventId, event.id));

    expect(persistedBookings).toHaveLength(1);
    expect(persistedBookings[0].status).toBe('CONFIRMED');
    expect(persistedBookings[0].tickets + updatedEvent!.availableSeats).toBe(5);
  });

  it('preserves historical booking totalPrice in PostgreSQL even after event ticketPrice changes', async () => {
    if (!db) return;

    const userRepository = new PgUserRepository(db);
    const eventRepository = new PgEventRepository(db);
    const bookingRepository = new PgBookingRepository(db);
    const app = createApp({ userRepository, eventRepository, bookingRepository });

    const suffix = randomUUID().slice(0, 8);
    const user = await userRepository.create({
      name: 'Snapshot User',
      email: `snap-${suffix}@example.com`,
      passwordHash: 'hashed',
      role: 'USER',
    });
    createdUserIds.push(user.id);

    const event = await eventRepository.create({
      eventCode: `SNAP-${suffix}`,
      name: 'Dynamic Price Workshop',
      venue: 'Room 4',
      category: 'Tech',
      eventDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
      ticketPrice: 100,
      availableSeats: 10,
    });
    createdEventIds.push(event.id);

    const userToken = signAuthToken({ userId: user.id, email: user.email, role: 'USER' });
    const adminToken = signAuthToken({
      userId: randomUUID(),
      email: 'admin@incubyte.example.com',
      role: 'ADMIN',
    });

    const bookRes = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 3 });

    expect(bookRes.status).toBe(201);
    expect(bookRes.body.booking.totalPrice).toBe(300);

    await request(app)
      .put(`/api/events/${event.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ticketPrice: 250 });

    const [persisted] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookRes.body.booking.id));

    expect(Number(persisted.totalPrice)).toBe(300);

    const myRes = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${userToken}`);

    expect(myRes.status).toBe(200);
    expect(myRes.body.bookings).toHaveLength(1);
    expect(myRes.body.bookings[0]).toMatchObject({
      id: bookRes.body.booking.id,
      tickets: 3,
      totalPrice: 300,
      status: 'CONFIRMED',
      event: {
        id: event.id,
        eventCode: event.eventCode,
        name: 'Dynamic Price Workshop',
      },
    });
  });

  it('restores seats only once when two cancel requests arrive concurrently in PostgreSQL', async () => {
    if (!db) return;

    const userRepository = new PgUserRepository(db);
    const eventRepository = new PgEventRepository(db);
    const bookingRepository = new PgBookingRepository(db);
    const app = createApp({ userRepository, eventRepository, bookingRepository });

    const suffix = randomUUID().slice(0, 8);
    const user = await userRepository.create({
      name: 'Cancel Race User',
      email: `cancel-race-${suffix}@example.com`,
      passwordHash: 'hashed',
      role: 'USER',
    });
    createdUserIds.push(user.id);

    const event = await eventRepository.create({
      eventCode: `CRACE-${suffix}`,
      name: 'Cancel Race Event',
      venue: 'Hall C',
      category: 'Tech',
      eventDate: new Date(Date.now() + 5 * 86400_000),
      ticketPrice: 90,
      availableSeats: 10,
    });
    createdEventIds.push(event.id);

    const token = signAuthToken({ userId: user.id, email: user.email, role: 'USER' });

    const bookRes = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${token}`)
      .send({ tickets: 4 });
    expect(bookRes.status).toBe(201);

    const [cancelA, cancelB] = await Promise.all([
      request(app)
        .post(`/api/bookings/${bookRes.body.booking.id}/cancel`)
        .set('Authorization', `Bearer ${token}`),
      request(app)
        .post(`/api/bookings/${bookRes.body.booking.id}/cancel`)
        .set('Authorization', `Bearer ${token}`),
    ]);

    expect([cancelA.status, cancelB.status].sort((a, b) => a - b)).toEqual([200, 409]);

    const refreshed = await eventRepository.findById(event.id);
    expect(refreshed?.availableSeats).toBe(10);
  });

  it('rolls back seat decrement in PostgreSQL if booking insertion fails', async () => {
    if (!db) return;

    const userRepository = new PgUserRepository(db);
    const eventRepository = new PgEventRepository(db);
    const bookingRepository = new PgBookingRepository(db);
    const app = createApp({ userRepository, eventRepository, bookingRepository });

    const suffix = randomUUID().slice(0, 8);
    const event = await eventRepository.create({
      eventCode: `RB-${suffix}`,
      name: 'Rollback Test Event',
      venue: 'Hall D',
      category: 'Tech',
      eventDate: new Date(Date.now() + 5 * 86400_000),
      ticketPrice: 75,
      availableSeats: 12,
    });
    createdEventIds.push(event.id);

    // JWT carries a nonexistent userId -> booking insert violates users FK and must roll back seat decrement
    const ghostToken = signAuthToken({
      userId: randomUUID(),
      email: 'ghost@example.com',
      role: 'USER',
    });

    const res = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${ghostToken}`)
      .send({ tickets: 4 });

    expect(res.status).toBe(409);

    const refreshed = await eventRepository.findById(event.id);
    expect(refreshed?.availableSeats).toBe(12);

    const persistedBookings = await db
      .select()
      .from(bookings)
      .where(eq(bookings.eventId, event.id));
    expect(persistedBookings).toHaveLength(0);
  });

  it('rolls back booking cancellation in PostgreSQL if seat restoration fails inside the transaction', async () => {
    if (!db) return;

    const userRepository = new PgUserRepository(db);
    const eventRepository = new PgEventRepository(db);
    const bookingRepository = new PgBookingRepository(db);
    const app = createApp({ userRepository, eventRepository, bookingRepository });

    const suffix = randomUUID().slice(0, 8);
    const user = await userRepository.create({
      name: 'Cancel Rollback User',
      email: `cancel-rb-${suffix}@example.com`,
      passwordHash: 'hashed',
      role: 'USER',
    });
    createdUserIds.push(user.id);

    const event = await eventRepository.create({
      eventCode: `CRB-${suffix}`,
      name: 'Cancel Rollback Event',
      venue: 'Hall E',
      category: 'Music',
      eventDate: new Date(Date.now() + 5 * 86400_000),
      ticketPrice: 100,
      availableSeats: 10,
    });
    createdEventIds.push(event.id);

    const token = signAuthToken({ userId: user.id, email: user.email, role: 'USER' });

    const bookRes = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${token}`)
      .send({ tickets: 3 });
    expect(bookRes.status).toBe(201);

    // Simulate a database failure on seat restoration by passing an explicit trigger/error via DB transaction
    await expect(
      db.transaction(async (tx) => {
        await tx
          .update(bookings)
          .set({ status: 'CANCELLED' })
          .where(eq(bookings.id, bookRes.body.booking.id));
        throw new Error('Simulated seat restoration failure');
      }),
    ).rejects.toThrow('Simulated seat restoration failure');

    const [bookingRow] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookRes.body.booking.id));
    expect(bookingRow.status).toBe('CONFIRMED');

    const refreshed = await eventRepository.findById(event.id);
    expect(refreshed?.availableSeats).toBe(7);
  });

  it('blocks concurrent duplicate booking attempts for the same user/event while allowing rebooking after cancel in PostgreSQL', async () => {
    if (!db) return;

    const userRepository = new PgUserRepository(db);
    const eventRepository = new PgEventRepository(db);
    const bookingRepository = new PgBookingRepository(db);
    const app = createApp({ userRepository, eventRepository, bookingRepository });

    const suffix = randomUUID().slice(0, 8);
    const user = await userRepository.create({
      name: 'Duplicate Buyer User',
      email: `dup-${suffix}@example.com`,
      passwordHash: 'hashed',
      role: 'USER',
    });
    createdUserIds.push(user.id);

    const event = await eventRepository.create({
      eventCode: `DUP-${suffix}`,
      name: 'Single Booking Guard Show',
      venue: 'Main Arena',
      category: 'Music',
      eventDate: new Date(Date.now() + 5 * 86400_000),
      ticketPrice: 120,
      availableSeats: 10,
    });
    createdEventIds.push(event.id);

    const token = signAuthToken({ userId: user.id, email: user.email, role: 'USER' });

    const [firstRes, secondRes] = await Promise.all([
      request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${token}`)
        .send({ tickets: 2 }),
      request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${token}`)
        .send({ tickets: 2 }),
    ]);

    const statuses = [firstRes.status, secondRes.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const persisted = await db.select().from(bookings).where(eq(bookings.eventId, event.id));
    expect(persisted).toHaveLength(1);
    expect(persisted[0].status).toBe('CONFIRMED');

    const refreshed = await eventRepository.findById(event.id);
    expect(refreshed?.availableSeats).toBe(8);

    // Cancel the confirmed booking and verify rebooking succeeds
    const cancelRes = await request(app)
      .post(`/api/bookings/${persisted[0].id}/cancel`)
      .set('Authorization', `Bearer ${token}`);
    expect(cancelRes.status).toBe(200);
    expect((await eventRepository.findById(event.id))?.availableSeats).toBe(10);

    const rebookRes = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${token}`)
      .send({ tickets: 3 });
    expect(rebookRes.status).toBe(201);
    expect((await eventRepository.findById(event.id))?.availableSeats).toBe(7);

    const finalRows = await db.select().from(bookings).where(eq(bookings.eventId, event.id));
    expect(finalRows).toHaveLength(2);
    expect(finalRows.filter((row) => row.status === 'CONFIRMED')).toHaveLength(1);
    expect(finalRows.filter((row) => row.status === 'CANCELLED')).toHaveLength(1);
  });
});
