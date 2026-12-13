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

describe('Task 2.1 — Booking Creation (POST /api/events/:id/book)', () => {
  let userRepository: InMemoryUserRepository;
  let eventRepository: InMemoryEventRepository;
  let bookingRepository: InMemoryBookingRepository;
  let app: ReturnType<typeof createApp>;
  let userToken: string;
  let adminToken: string;
  let userId: string;

  const futureDate = (daysFromNow: number): Date =>
    new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000);

  beforeEach(async () => {
    userRepository = new InMemoryUserRepository();
    eventRepository = new InMemoryEventRepository();
    bookingRepository = new InMemoryBookingRepository(eventRepository);
    app = createApp({ userRepository, eventRepository, bookingRepository });

    const user = await userRepository.create({
      name: 'Ticket Buyer',
      email: 'buyer@example.com',
      passwordHash: 'hashed',
      role: 'USER',
    });
    userId = user.id;

    userToken = signAuthToken({
      userId: user.id,
      email: user.email,
      role: 'USER',
    });
    adminToken = signAuthToken({
      userId: randomUUID(),
      email: 'admin@incubyte.example.com',
      role: 'ADMIN',
    });
  });

  it('requires authentication', async () => {
    const res = await request(app)
      .post(`/api/events/${randomUUID()}/book`)
      .send({ tickets: 2 });

    expect(res.status).toBe(401);
  });

  it('validates event UUID and ticket quantity with Zod', async () => {
    const badIdRes = await request(app)
      .post('/api/events/not-a-uuid/book')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 2 });
    expect(badIdRes.status).toBe(400);

    const event = await eventRepository.create({
      eventCode: 'EVT-VAL',
      name: 'Validation Concert',
      venue: 'Main Hall',
      category: 'Music',
      eventDate: futureDate(5),
      ticketPrice: 100,
      availableSeats: 20,
    });

    for (const badTickets of [0, -3, 1.5, 'two', undefined]) {
      const res = await request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .send(badTickets === undefined ? {} : { tickets: badTickets });

      expect(res.status).toBe(400);
    }
  });

  it('returns 404 for nonexistent event', async () => {
    const res = await request(app)
      .post(`/api/events/${randomUUID()}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 });

    expect(res.status).toBe(404);
  });

  it('rejects booking for past events with 400', async () => {
    const pastEvent = await eventRepository.create({
      eventCode: 'PAST-EVT',
      name: 'Yesterday Show',
      venue: 'Old Theater',
      category: 'Drama',
      eventDate: new Date(Date.now() - 3600_000),
      ticketPrice: 75,
      availableSeats: 10,
    });

    const res = await request(app)
      .post(`/api/events/${pastEvent.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 });

    expect(res.status).toBe(400);
  });

  it('rejects booking when event is sold out or requested tickets exceed available seats', async () => {
    const soldOutEvent = await eventRepository.create({
      eventCode: 'SOLD-0',
      name: 'Sold Out Event',
      venue: 'Arena',
      category: 'Sports',
      eventDate: futureDate(4),
      ticketPrice: 50,
      availableSeats: 0,
    });

    const soldOutRes = await request(app)
      .post(`/api/events/${soldOutEvent.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 });
    expect(soldOutRes.status).toBe(409);

    const limitedEvent = await eventRepository.create({
      eventCode: 'LIM-3',
      name: 'Limited Seats',
      venue: 'Studio',
      category: 'Workshop',
      eventDate: futureDate(4),
      ticketPrice: 50,
      availableSeats: 3,
    });

    const exceedRes = await request(app)
      .post(`/api/events/${limitedEvent.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 4 });
    expect(exceedRes.status).toBe(409);
  });

  it('books multiple tickets, enforces one active booking per user/event, permits other events & rebooking after cancel, and freezes prices', async () => {
    const event = await eventRepository.create({
      eventCode: 'CONF-2027',
      name: 'Systems Summit',
      venue: 'Bengaluru Convention Center',
      category: 'Technology',
      eventDate: futureDate(10),
      ticketPrice: 149.5,
      availableSeats: 10,
    });
    const secondEvent = await eventRepository.create({
      eventCode: 'CONF-2028',
      name: 'Database Internals Day',
      venue: 'Pune Hall',
      category: 'Technology',
      eventDate: futureDate(12),
      ticketPrice: 120,
      availableSeats: 10,
    });

    const res = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 2 });

    expect(res.status).toBe(201);
    expect(res.body.booking).toMatchObject({
      userId,
      eventId: event.id,
      tickets: 2,
      totalPrice: 299,
      status: 'CONFIRMED',
    });

    // Duplicate active booking for the same event must be rejected with 409
    const duplicateRes = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 });
    expect(duplicateRes.status).toBe(409);

    // Same user can still book a different event
    const otherEventRes = await request(app)
      .post(`/api/events/${secondEvent.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 3 });
    expect(otherEventRes.status).toBe(201);

    const refreshedEvent = await eventRepository.findById(event.id);
    expect(refreshedEvent?.availableSeats).toBe(8);

    // Update ticket price later; earlier booking totalPrice must remain intact
    const priceChangeRes = await request(app)
      .put(`/api/events/${event.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ticketPrice: 500 });
    expect(priceChangeRes.status).toBe(200);

    const storedBooking = await bookingRepository.findById(res.body.booking.id);
    expect(storedBooking?.totalPrice).toBe(299);

    // Cancelling the active booking restores seats and allows rebooking
    const cancelRes = await request(app)
      .post(`/api/bookings/${res.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(cancelRes.status).toBe(200);
    expect((await eventRepository.findById(event.id))?.availableSeats).toBe(10);

    const rebookRes = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 });
    expect(rebookRes.status).toBe(201);
    expect(rebookRes.body.booking).toMatchObject({
      userId,
      eventId: event.id,
      tickets: 1,
      totalPrice: 500,
      status: 'CONFIRMED',
    });
    expect((await eventRepository.findById(event.id))?.availableSeats).toBe(9);
  });
});

describe('Task 2.2 — My Bookings (GET /api/bookings/me)', () => {
  let userRepository: InMemoryUserRepository;
  let eventRepository: InMemoryEventRepository;
  let bookingRepository: InMemoryBookingRepository;
  let app: ReturnType<typeof createApp>;
  let userAToken: string;
  let userBToken: string;

  beforeEach(async () => {
    userRepository = new InMemoryUserRepository();
    eventRepository = new InMemoryEventRepository();
    bookingRepository = new InMemoryBookingRepository(eventRepository);
    app = createApp({ userRepository, eventRepository, bookingRepository });

    const userA = await userRepository.create({
      name: 'User A',
      email: 'usera@example.com',
      passwordHash: 'hashed',
      role: 'USER',
    });
    const userB = await userRepository.create({
      name: 'User B',
      email: 'userb@example.com',
      passwordHash: 'hashed',
      role: 'USER',
    });

    userAToken = signAuthToken({ userId: userA.id, email: userA.email, role: 'USER' });
    userBToken = signAuthToken({ userId: userB.id, email: userB.email, role: 'USER' });
  });

  it('requires authentication', async () => {
    const res = await request(app).get('/api/bookings/me');
    expect(res.status).toBe(401);
  });

  it('returns empty list when user has no bookings', async () => {
    const res = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${userAToken}`);

    expect(res.status).toBe(200);
    expect(res.body.bookings).toEqual([]);
  });

  it('returns only logged-in user bookings with event details, sorted newest first', async () => {
    const event1 = await eventRepository.create({
      eventCode: 'MY-1',
      name: 'First Event',
      venue: 'Venue 1',
      category: 'Music',
      eventDate: new Date(Date.now() + 5 * 86400_000),
      ticketPrice: 100,
      availableSeats: 20,
    });
    const event2 = await eventRepository.create({
      eventCode: 'MY-2',
      name: 'Second Event',
      venue: 'Venue 2',
      category: 'Tech',
      eventDate: new Date(Date.now() + 8 * 86400_000),
      ticketPrice: 250,
      availableSeats: 20,
    });

    await request(app)
      .post(`/api/events/${event1.id}/book`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ tickets: 1 });

    // Ensure distinct timestamp for deterministic newest-first sorting
    await new Promise((resolve) => setTimeout(resolve, 15));

    await request(app)
      .post(`/api/events/${event2.id}/book`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ tickets: 2 });

    await request(app)
      .post(`/api/events/${event1.id}/book`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ tickets: 3 });

    const res = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${userAToken}`);

    expect(res.status).toBe(200);
    expect(res.body.bookings).toHaveLength(2);
    expect(res.body.bookings[0]).toMatchObject({
      tickets: 2,
      totalPrice: 500,
      status: 'CONFIRMED',
      event: {
        id: event2.id,
        eventCode: 'MY-2',
        name: 'Second Event',
        venue: 'Venue 2',
        category: 'Tech',
      },
    });
    expect(res.body.bookings[1]).toMatchObject({
      tickets: 1,
      totalPrice: 100,
      status: 'CONFIRMED',
      event: {
        id: event1.id,
        eventCode: 'MY-1',
        name: 'First Event',
      },
    });
  });
});

describe('Task 2.3 — Booking Cancellation (POST /api/bookings/:id/cancel)', () => {
  let userRepository: InMemoryUserRepository;
  let eventRepository: InMemoryEventRepository;
  let bookingRepository: InMemoryBookingRepository;
  let app: ReturnType<typeof createApp>;
  let ownerToken: string;
  let otherUserToken: string;

  beforeEach(async () => {
    userRepository = new InMemoryUserRepository();
    eventRepository = new InMemoryEventRepository();
    bookingRepository = new InMemoryBookingRepository(eventRepository);
    app = createApp({ userRepository, eventRepository, bookingRepository });

    const owner = await userRepository.create({
      name: 'Owner',
      email: 'owner@example.com',
      passwordHash: 'hashed',
      role: 'USER',
    });
    const other = await userRepository.create({
      name: 'Other',
      email: 'other@example.com',
      passwordHash: 'hashed',
      role: 'USER',
    });

    ownerToken = signAuthToken({ userId: owner.id, email: owner.email, role: 'USER' });
    otherUserToken = signAuthToken({ userId: other.id, email: other.email, role: 'USER' });
  });

  it('requires authentication and validates booking UUID', async () => {
    const unauthRes = await request(app).post(`/api/bookings/${randomUUID()}/cancel`);
    expect(unauthRes.status).toBe(401);

    const badIdRes = await request(app)
      .post('/api/bookings/not-a-uuid/cancel')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(badIdRes.status).toBe(400);
  });

  it('returns 404 for unknown booking and 403 when another user tries to cancel', async () => {
    const missingRes = await request(app)
      .post(`/api/bookings/${randomUUID()}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(missingRes.status).toBe(404);

    const event = await eventRepository.create({
      eventCode: 'CAN-1',
      name: 'Cancellable Show',
      venue: 'Theater',
      category: 'Drama',
      eventDate: new Date(Date.now() + 5 * 86400_000),
      ticketPrice: 80,
      availableSeats: 15,
    });

    const bookRes = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ tickets: 3 });

    const forbiddenRes = await request(app)
      .post(`/api/bookings/${bookRes.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${otherUserToken}`);
    expect(forbiddenRes.status).toBe(403);

    const adminToken = signAuthToken({
      userId: randomUUID(),
      email: 'admin@incubyte.example.com',
      role: 'ADMIN',
    });
    const adminForbiddenRes = await request(app)
      .post(`/api/bookings/${bookRes.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminForbiddenRes.status).toBe(403);
  });

  it('cancels a CONFIRMED booking, restores seats, and rejects double cancellation', async () => {
    const event = await eventRepository.create({
      eventCode: 'CAN-2',
      name: 'Tech Talk',
      venue: 'Auditorium',
      category: 'Tech',
      eventDate: new Date(Date.now() + 5 * 86400_000),
      ticketPrice: 150,
      availableSeats: 10,
    });

    const bookRes = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ tickets: 4 });

    expect((await eventRepository.findById(event.id))?.availableSeats).toBe(6);

    const cancelRes = await request(app)
      .post(`/api/bookings/${bookRes.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.booking).toMatchObject({
      id: bookRes.body.booking.id,
      status: 'CANCELLED',
      tickets: 4,
    });
    expect((await eventRepository.findById(event.id))?.availableSeats).toBe(10);

    const doubleCancelRes = await request(app)
      .post(`/api/bookings/${bookRes.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(doubleCancelRes.status).toBe(409);
    expect((await eventRepository.findById(event.id))?.availableSeats).toBe(10);
  });

  it('rejects cancelling a booking for a past event', async () => {
    const event = await eventRepository.create({
      eventCode: 'CAN-PAST',
      name: 'Soon Past Event',
      venue: 'Hall',
      category: 'Music',
      eventDate: new Date(Date.now() + 5 * 86400_000),
      ticketPrice: 60,
      availableSeats: 10,
    });

    const bookRes = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ tickets: 2 });

    // Simulate event date now in the past
    await eventRepository.update(event.id, {
      eventDate: new Date(Date.now() - 3600_000),
    });

    const cancelRes = await request(app)
      .post(`/api/bookings/${bookRes.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(cancelRes.status).toBe(400);
    expect((await eventRepository.findById(event.id))?.availableSeats).toBe(8);
  });
});
