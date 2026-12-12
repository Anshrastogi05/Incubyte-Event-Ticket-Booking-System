import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import { bookings, events, users } from '../db/schema';
import { seedSyntheticData } from '../db/seedSynthetic';
import { generateSyntheticDataset, validateSyntheticDataset } from '../db/syntheticData';

const testDbUrl = process.env.TEST_DATABASE_URL;
const describeIfDb = testDbUrl ? describe : describe.skip;

describe('Synthetic Data Generator & Safeguards', () => {
  it('generates deterministic, consistent synthetic users, events, and bookings', () => {
    const fixedNow = new Date('2027-01-15T10:00:00.000Z');
    const datasetA = generateSyntheticDataset({ referenceDate: fixedNow });
    const datasetB = generateSyntheticDataset({ referenceDate: fixedNow });

    expect(datasetA).toEqual(datasetB);
    expect(datasetA.users.length).toBeGreaterThanOrEqual(5);
    expect(datasetA.users.length).toBeLessThanOrEqual(6);
    expect(datasetA.events.length).toBeGreaterThanOrEqual(10);
    expect(datasetA.events.length).toBeLessThanOrEqual(15);

    const upcomingCount = datasetA.events.filter(
      (evt) => evt.eventDate.getTime() > fixedNow.getTime(),
    ).length;
    const pastCount = datasetA.events.filter(
      (evt) => evt.eventDate.getTime() <= fixedNow.getTime(),
    ).length;
    expect(upcomingCount).toBeGreaterThan(0);
    expect(pastCount).toBeGreaterThan(0);

    const confirmedCount = datasetA.bookings.filter((b) => b.status === 'CONFIRMED').length;
    const cancelledCount = datasetA.bookings.filter((b) => b.status === 'CANCELLED').length;
    expect(confirmedCount).toBeGreaterThan(0);
    expect(cancelledCount).toBeGreaterThan(0);

    expect(() => validateSyntheticDataset(datasetA)).not.toThrow();

    for (const evt of datasetA.events) {
      const confirmedTickets = datasetA.bookings
        .filter((b) => b.eventCode === evt.eventCode && b.status === 'CONFIRMED')
        .reduce((sum, b) => sum + b.tickets, 0);
      expect(confirmedTickets).toBeLessThanOrEqual(evt.totalSeats);
      expect(evt.totalSeats - confirmedTickets).toBeGreaterThanOrEqual(0);
    }
  });

  it('refuses to run synthetic seeding in production or without admin env vars', async () => {
    await expect(
      seedSyntheticData({
        envSource: {
          NODE_ENV: 'production',
          ADMIN_NAME: 'Admin',
          ADMIN_EMAIL: 'admin@example.com',
          ADMIN_PASSWORD: 'StrongPassword1!',
        },
      }),
    ).rejects.toThrow(/production/i);

    await expect(
      seedSyntheticData({
        envSource: {
          NODE_ENV: 'test',
        },
      }),
    ).rejects.toThrow(/Invalid admin seed environment variables/i);
  });
});

describeIfDb('Synthetic Seed PostgreSQL Idempotency & Integrity', () => {
  const db = testDbUrl ? getDb(testDbUrl) : null;
  const namespace = `t${randomUUID().slice(0, 6)}`;
  const adminEmail = `syn-admin-${namespace}@example.com`;
  const dataset = generateSyntheticDataset({ namespace });

  afterAll(async () => {
    if (!db) return;
    const bookingIds = dataset.bookings.map((b) => b.id);
    const eventCodes = dataset.events.map((e) => e.eventCode);
    const userEmails = [...dataset.users.map((u) => u.email), adminEmail];

    if (bookingIds.length > 0) {
      await db.delete(bookings).where(inArray(bookings.id, bookingIds));
    }
    if (eventCodes.length > 0) {
      await db.delete(events).where(inArray(events.eventCode, eventCodes));
    }
    if (userEmails.length > 0) {
      await db.delete(users).where(inArray(users.email, userEmails));
    }
  });

  it('seeds PostgreSQL transactionally and remains idempotent across repeated runs', async () => {
    if (!db) return;

    const envSource: NodeJS.ProcessEnv = {
      NODE_ENV: 'test',
      ADMIN_NAME: 'Synthetic Test Admin',
      ADMIN_EMAIL: adminEmail,
      ADMIN_PASSWORD: 'AdminPassword123!',
      SYNTHETIC_USER_PASSWORD: 'UserPassword123!',
    };

    const firstRun = await seedSyntheticData({ db, envSource, namespace });
    expect(firstRun.usersInserted).toBe(dataset.users.length);
    expect(firstRun.eventsInserted).toBe(dataset.events.length);
    expect(firstRun.bookingsInserted).toBe(dataset.bookings.length);

    const secondRun = await seedSyntheticData({ db, envSource, namespace });
    expect(secondRun.usersInserted).toBe(0);
    expect(secondRun.eventsInserted).toBe(0);
    expect(secondRun.bookingsInserted).toBe(0);

    const dbEvents = await db
      .select()
      .from(events)
      .where(
        inArray(
          events.eventCode,
          dataset.events.map((e) => e.eventCode),
        ),
      );
    expect(dbEvents).toHaveLength(dataset.events.length);

    const dbBookings = await db
      .select()
      .from(bookings)
      .where(
        inArray(
          bookings.id,
          dataset.bookings.map((b) => b.id),
        ),
      );
    expect(dbBookings).toHaveLength(dataset.bookings.length);

    for (const dbEvent of dbEvents) {
      const spec = dataset.events.find((e) => e.eventCode === dbEvent.eventCode)!;
      const confirmedTickets = dbBookings
        .filter((b) => b.eventId === dbEvent.id && b.status === 'CONFIRMED')
        .reduce((sum, b) => sum + b.tickets, 0);

      expect(dbEvent.availableSeats).toBe(spec.totalSeats - confirmedTickets);
      expect(dbEvent.availableSeats).toBeGreaterThanOrEqual(0);
    }

    for (const dbBooking of dbBookings) {
      const dbEvent = dbEvents.find((e) => e.id === dbBooking.eventId);
      expect(dbEvent).toBeDefined();
      expect(Number(dbBooking.totalPrice)).toBe(
        Number((Number(dbEvent!.ticketPrice) * dbBooking.tickets).toFixed(2)),
      );
    }

    const [adminUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, adminEmail))
      .limit(1);
    expect(adminUser?.role).toBe('ADMIN');
  });
});
