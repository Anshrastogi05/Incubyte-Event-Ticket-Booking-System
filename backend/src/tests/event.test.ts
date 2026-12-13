import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { EventService } from '../services/eventService';
import { signAuthToken } from '../utils/jwt';
import { InMemoryEventRepository, InMemoryUserRepository } from './helpers/inMemoryRepositories';

describe('Event Management Module', () => {
  let userRepository: InMemoryUserRepository;
  let eventRepository: InMemoryEventRepository;
  let eventService: EventService;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;
  let userToken: string;

  const futureDate = (daysFromNow: number): string =>
    new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000).toISOString();

  beforeEach(() => {
    userRepository = new InMemoryUserRepository();
    eventRepository = new InMemoryEventRepository();
    eventService = new EventService(eventRepository);
    app = createApp({ userRepository, eventRepository });

    adminToken = signAuthToken({
      userId: randomUUID(),
      email: 'admin@incubyte.example.com',
      role: 'ADMIN',
    });
    userToken = signAuthToken({
      userId: randomUUID(),
      email: 'user@incubyte.example.com',
      role: 'USER',
    });
  });

  describe('EventService unit tests', () => {
    it('creates an event with valid data', async () => {
      const created = await eventService.createEvent({
        eventCode: 'CONF-2027',
        name: 'Incubyte Dev Summit',
        venue: 'Bengaluru Arena',
        category: 'Conference',
        eventDate: new Date(futureDate(10)),
        ticketPrice: 499.99,
        availableSeats: 200,
      });

      expect(created.id).toBeTypeOf('string');
      expect(created.eventCode).toBe('CONF-2027');
      expect(created.availableSeats).toBe(200);
    });

    it('rejects duplicate event code', async () => {
      await eventService.createEvent({
        eventCode: 'CONF-2027',
        name: 'Summit 1',
        venue: 'Hall A',
        category: 'Conference',
        eventDate: new Date(futureDate(10)),
        ticketPrice: 100,
        availableSeats: 50,
      });

      await expect(
        eventService.createEvent({
          eventCode: 'CONF-2027',
          name: 'Summit 2',
          venue: 'Hall B',
          category: 'Conference',
          eventDate: new Date(futureDate(12)),
          ticketPrice: 150,
          availableSeats: 60,
        }),
      ).rejects.toMatchObject({ statusCode: 409 });
    });

    it('refuses deleting an event that has existing bookings', async () => {
      const created = await eventService.createEvent({
        eventCode: 'BOOKED-1',
        name: 'Sold Out Show',
        venue: 'Main Stage',
        category: 'Music',
        eventDate: new Date(futureDate(5)),
        ticketPrice: 250,
        availableSeats: 10,
      });

      eventRepository.markEventAsBooked(created.id);

      await expect(eventService.deleteEvent(created.id)).rejects.toMatchObject({
        statusCode: 409,
      });
    });

    it('adds seats safely and rejects non-positive quantities', async () => {
      const created = await eventService.createEvent({
        eventCode: 'SEAT-1',
        name: 'Workshop',
        venue: 'Room 101',
        category: 'Workshop',
        eventDate: new Date(futureDate(5)),
        ticketPrice: 50,
        availableSeats: 25,
      });

      const updated = await eventService.addSeats(created.id, 15);
      expect(updated.availableSeats).toBe(40);

      await expect(eventService.addSeats(created.id, 0)).rejects.toMatchObject({
        statusCode: 400,
      });
      await expect(eventService.addSeats(created.id, -5)).rejects.toMatchObject({
        statusCode: 400,
      });
    });
  });

  describe('POST /api/events', () => {
    it('allows ADMIN to create a valid event', async () => {
      const res = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: 'ROCK-001',
          name: 'Rock Night',
          venue: 'Stadium A',
          category: 'Music',
          eventDate: futureDate(7),
          ticketPrice: 120.5,
          availableSeats: 500,
        });

      expect(res.status).toBe(201);
      expect(res.body.event).toMatchObject({
        eventCode: 'ROCK-001',
        name: 'Rock Night',
        venue: 'Stadium A',
        category: 'Music',
        ticketPrice: 120.5,
        availableSeats: 500,
      });
    });

    it('forbids USER role from creating events', async () => {
      const res = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          eventCode: 'ROCK-001',
          name: 'Rock Night',
          venue: 'Stadium A',
          category: 'Music',
          eventDate: futureDate(7),
          ticketPrice: 120,
          availableSeats: 500,
        });

      expect(res.status).toBe(403);
    });

    it('rejects duplicate eventCode with 409', async () => {
      const payload = {
        eventCode: 'DUP-001',
        name: 'Event One',
        venue: 'Venue A',
        category: 'Tech',
        eventDate: futureDate(5),
        ticketPrice: 50,
        availableSeats: 100,
      };

      await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(payload);

      const res = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...payload, name: 'Event Two' });

      expect(res.status).toBe(409);
    });

    it('rejects negative ticketPrice with 400', async () => {
      const res = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: 'NEG-PRICE',
          name: 'Bad Price Event',
          venue: 'Hall',
          category: 'Tech',
          eventDate: futureDate(5),
          ticketPrice: -10,
          availableSeats: 50,
        });

      expect(res.status).toBe(400);
    });

    it('rejects negative availableSeats with 400', async () => {
      const res = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: 'NEG-SEAT',
          name: 'Bad Seats Event',
          venue: 'Hall',
          category: 'Tech',
          eventDate: futureDate(5),
          ticketPrice: 10,
          availableSeats: -1,
        });

      expect(res.status).toBe(400);
    });

    it('rejects invalid or past eventDate with 400', async () => {
      const invalidRes = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: 'BAD-DATE',
          name: 'Invalid Date',
          venue: 'Hall',
          category: 'Tech',
          eventDate: 'not-a-date',
          ticketPrice: 10,
          availableSeats: 10,
        });

      expect(invalidRes.status).toBe(400);

      const pastRes = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: 'PAST-DATE',
          name: 'Past Event',
          venue: 'Hall',
          category: 'Tech',
          eventDate: new Date(Date.now() - 86400000).toISOString(),
          ticketPrice: 10,
          availableSeats: 10,
        });

      expect(pastRes.status).toBe(400);
    });
  });

  describe('GET /api/events', () => {
    it('allows unauthenticated visitors to view upcoming events and search schedule while protecting mutations', async () => {
      await eventRepository.create({
        eventCode: 'PUB-1',
        name: 'Public Showcase',
        venue: 'Open Plaza',
        category: 'Tech',
        eventDate: new Date(futureDate(4)),
        ticketPrice: 50,
        availableSeats: 25,
      });

      const listRes = await request(app).get('/api/events');
      expect(listRes.status).toBe(200);
      expect(listRes.body.events).toHaveLength(1);

      const searchRes = await request(app).get('/api/events/search?category=Tech');
      expect(searchRes.status).toBe(200);
      expect(searchRes.body.events).toHaveLength(1);

      const createRes = await request(app).post('/api/events').send({});
      expect(createRes.status).toBe(401);
    });

    it('returns only upcoming events ordered by eventDate', async () => {
      await eventRepository.create({
        eventCode: 'PAST-1',
        name: 'Past Show',
        venue: 'Old Hall',
        category: 'Music',
        eventDate: new Date(Date.now() - 86400000),
        ticketPrice: 40,
        availableSeats: 20,
      });
      await eventRepository.create({
        eventCode: 'FUT-2',
        name: 'Later Show',
        venue: 'Hall B',
        category: 'Tech',
        eventDate: new Date(futureDate(10)),
        ticketPrice: 80,
        availableSeats: 100,
      });
      await eventRepository.create({
        eventCode: 'FUT-1',
        name: 'Sooner Show',
        venue: 'Hall A',
        category: 'Tech',
        eventDate: new Date(futureDate(3)),
        ticketPrice: 60,
        availableSeats: 50,
      });

      const res = await request(app)
        .get('/api/events')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.events).toHaveLength(2);
      expect(res.body.events.map((e: { eventCode: string }) => e.eventCode)).toEqual([
        'FUT-1',
        'FUT-2',
      ]);
    });
  });

  describe('GET /api/events/search', () => {
    beforeEach(async () => {
      await eventRepository.create({
        eventCode: 'S-1',
        name: 'Jazz Evening',
        venue: 'Blue Note Club',
        category: 'Music',
        eventDate: new Date(futureDate(4)),
        ticketPrice: 45,
        availableSeats: 80,
      });
      await eventRepository.create({
        eventCode: 'S-2',
        name: 'TypeScript Conf',
        venue: 'Convention Center',
        category: 'Technology',
        eventDate: new Date(futureDate(15)),
        ticketPrice: 150,
        availableSeats: 300,
      });
      await eventRepository.create({
        eventCode: 'S-3',
        name: 'Indie Rock Live',
        venue: 'Blue Note Club',
        category: 'Music',
        eventDate: new Date(futureDate(30)),
        ticketPrice: 90,
        availableSeats: 120,
      });
    });

    it('filters by name, venue, category, date range, and price range', async () => {
      const byVenueAndCategory = await request(app)
        .get('/api/events/search')
        .query({ venue: 'blue note', category: 'music' })
        .set('Authorization', `Bearer ${userToken}`);

      expect(byVenueAndCategory.status).toBe(200);
      expect(byVenueAndCategory.body.events).toHaveLength(2);

      const byNameAndPrice = await request(app)
        .get('/api/events/search')
        .query({ name: 'Rock', minPrice: 80, maxPrice: 100 })
        .set('Authorization', `Bearer ${userToken}`);

      expect(byNameAndPrice.status).toBe(200);
      expect(byNameAndPrice.body.events).toHaveLength(1);
      expect(byNameAndPrice.body.events[0].eventCode).toBe('S-3');

      const byDateRange = await request(app)
        .get('/api/events/search')
        .query({ startDate: futureDate(10), endDate: futureDate(20) })
        .set('Authorization', `Bearer ${userToken}`);

      expect(byDateRange.status).toBe(200);
      expect(byDateRange.body.events).toHaveLength(1);
      expect(byDateRange.body.events[0].eventCode).toBe('S-2');
    });

    it('rejects invalid price range where minPrice > maxPrice', async () => {
      const res = await request(app)
        .get('/api/events/search')
        .query({ minPrice: 200, maxPrice: 50 })
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(400);
    });
  });

  describe('PUT /api/events/:id', () => {
    it('updates an event as ADMIN and rejects duplicate eventCode', async () => {
      const first = await eventRepository.create({
        eventCode: 'UPD-1',
        name: 'Original Name',
        venue: 'Venue 1',
        category: 'Tech',
        eventDate: new Date(futureDate(5)),
        ticketPrice: 50,
        availableSeats: 100,
      });
      await eventRepository.create({
        eventCode: 'UPD-2',
        name: 'Other Event',
        venue: 'Venue 2',
        category: 'Tech',
        eventDate: new Date(futureDate(6)),
        ticketPrice: 60,
        availableSeats: 100,
      });

      const okRes = await request(app)
        .put(`/api/events/${first.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Updated Name', ticketPrice: 75 });

      expect(okRes.status).toBe(200);
      expect(okRes.body.event.name).toBe('Updated Name');
      expect(okRes.body.event.ticketPrice).toBe(75);

      const dupRes = await request(app)
        .put(`/api/events/${first.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ eventCode: 'UPD-2' });

      expect(dupRes.status).toBe(409);
    });

    it('forbids USER role from updating an event', async () => {
      const created = await eventRepository.create({
        eventCode: 'UPD-3',
        name: 'Locked Event',
        venue: 'Venue 3',
        category: 'Tech',
        eventDate: new Date(futureDate(5)),
        ticketPrice: 50,
        availableSeats: 100,
      });

      const res = await request(app)
        .put(`/api/events/${created.id}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ name: 'Hacked' });

      expect(res.status).toBe(403);
    });
  });

  describe('DELETE /api/events/:id', () => {
    it('deletes an unbooked event as ADMIN', async () => {
      const created = await eventRepository.create({
        eventCode: 'DEL-1',
        name: 'Deletable Event',
        venue: 'Hall',
        category: 'Art',
        eventDate: new Date(futureDate(8)),
        ticketPrice: 30,
        availableSeats: 50,
      });

      const res = await request(app)
        .delete(`/api/events/${created.id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(await eventRepository.findById(created.id)).toBeNull();
    });

    it('returns 400 for malformed UUID and 404 for unknown UUID', async () => {
      const badIdRes = await request(app)
        .delete('/api/events/not-a-uuid')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(badIdRes.status).toBe(400);

      const missingRes = await request(app)
        .delete(`/api/events/${randomUUID()}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(missingRes.status).toBe(404);
    });

    it('returns 409 and preserves event when existing bookings exist', async () => {
      const created = await eventRepository.create({
        eventCode: 'DEL-BOOKED',
        name: 'Booked Event',
        venue: 'Hall',
        category: 'Art',
        eventDate: new Date(futureDate(8)),
        ticketPrice: 30,
        availableSeats: 50,
      });
      eventRepository.markEventAsBooked(created.id);

      const res = await request(app)
        .delete(`/api/events/${created.id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(409);
      expect(await eventRepository.findById(created.id)).not.toBeNull();
    });
  });

  describe('POST /api/events/:id/add-seats', () => {
    it('adds seats as ADMIN and rejects zero or negative quantities', async () => {
      const created = await eventRepository.create({
        eventCode: 'ADD-1',
        name: 'Seat Expansion Event',
        venue: 'Arena',
        category: 'Sports',
        eventDate: new Date(futureDate(9)),
        ticketPrice: 99,
        availableSeats: 10,
      });

      const zeroRes = await request(app)
        .post(`/api/events/${created.id}/add-seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ quantity: 0 });
      expect(zeroRes.status).toBe(400);

      const negRes = await request(app)
        .post(`/api/events/${created.id}/add-seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ quantity: -4 });
      expect(negRes.status).toBe(400);

      const okRes = await request(app)
        .post(`/api/events/${created.id}/add-seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ quantity: 25 });

      expect(okRes.status).toBe(200);
      expect(okRes.body.event.availableSeats).toBe(35);
    });
  });

  describe('Description, Featured status, and totalSeats integrity', () => {
    it('supports description & isFeatured and prevents reducing totalSeats below reserved seats', async () => {
      const { InMemoryBookingRepository } = await import('./helpers/inMemoryRepositories');
      const bookingRepo = new InMemoryBookingRepository(eventRepository);
      const user = await userRepository.create({
        name: 'Reserved User',
        email: 'res-seat@example.com',
        passwordHash: 'hashed',
        role: 'USER',
      });
      const localApp = createApp({
        userRepository,
        eventRepository,
        bookingRepository: bookingRepo,
      });

      const createRes = await request(localApp)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: 'FEAT-1',
          name: 'Featured Tech Keynote',
          description: 'Annual architecture keynote session.',
          venue: 'Main Auditorium',
          category: 'Technology',
          eventDate: futureDate(6),
          ticketPrice: 180,
          availableSeats: 12,
          isFeatured: true,
        });

      expect(createRes.status).toBe(201);
      expect(createRes.body.event).toMatchObject({
        description: 'Annual architecture keynote session.',
        isFeatured: true,
      });

      const eventId = createRes.body.event.id as string;
      const buyerToken = signAuthToken({ userId: user.id, email: user.email, role: 'USER' });

      const bookRes = await request(localApp)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({ tickets: 5 });
      expect(bookRes.status).toBe(201);

      // Cannot lower totalSeats below 5 already-booked tickets
      const tooLowRes = await request(localApp)
        .put(`/api/events/${eventId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ totalSeats: 4 });
      expect(tooLowRes.status).toBe(409);

      // Updating totalSeats to 20 yields 15 availableSeats (20 - 5 reserved)
      const resizeRes = await request(localApp)
        .put(`/api/events/${eventId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ totalSeats: 20, isFeatured: false });
      expect(resizeRes.status).toBe(200);
      expect(resizeRes.body.event).toMatchObject({
        availableSeats: 15,
        isFeatured: false,
      });
    });

    it('rejects USER role across all admin event endpoints and prevents duplicate eventCode on update', async () => {
      const eventA = await eventRepository.create({
        eventCode: 'DUP-A',
        name: 'Alpha Event',
        venue: 'Hall A',
        category: 'Music',
        eventDate: new Date(futureDate(5)),
        ticketPrice: 100,
        availableSeats: 20,
      });
      const eventB = await eventRepository.create({
        eventCode: 'DUP-B',
        name: 'Beta Event',
        venue: 'Hall B',
        category: 'Music',
        eventDate: new Date(futureDate(6)),
        ticketPrice: 100,
        availableSeats: 20,
      });

      const forbiddenCreate = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          eventCode: 'USR-TRY',
          name: 'Unauthorized Event',
          venue: 'Hall Z',
          category: 'Music',
          eventDate: futureDate(8),
          ticketPrice: 50,
          availableSeats: 10,
        });
      expect(forbiddenCreate.status).toBe(403);

      const forbiddenUpdate = await request(app)
        .put(`/api/events/${eventA.id}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ isFeatured: true });
      expect(forbiddenUpdate.status).toBe(403);

      const forbiddenSeats = await request(app)
        .post(`/api/events/${eventA.id}/add-seats`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ quantity: 5 });
      expect(forbiddenSeats.status).toBe(403);

      const forbiddenDelete = await request(app)
        .delete(`/api/events/${eventA.id}`)
        .set('Authorization', `Bearer ${userToken}`);
      expect(forbiddenDelete.status).toBe(403);

      const duplicateCodeUpdate = await request(app)
        .put(`/api/events/${eventB.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ eventCode: 'DUP-A' });
      expect(duplicateCodeUpdate.status).toBe(409);
    });
  });
});
