import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import { events, users } from '../db/schema';
import { PgEventRepository } from '../repositories/eventRepository';
import { PgUserRepository } from '../repositories/userRepository';

const testDbUrl = process.env.TEST_DATABASE_URL;
const describeIfDb = testDbUrl ? describe : describe.skip;

describeIfDb('PostgreSQL Drizzle Repositories Integration', () => {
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
      await db.delete(events).where(eq(events.id, eventId));
    }
    for (const userId of createdUserIds) {
      await db.delete(users).where(eq(users.id, userId));
    }
  });

  it('creates and queries users and events in PostgreSQL via Drizzle', async () => {
    if (!db) return;
    const userRepo = new PgUserRepository(db);
    const eventRepo = new PgEventRepository(db);

    const uniqueSuffix = randomUUID().slice(0, 8);
    const createdUser = await userRepo.create({
      name: 'PG Test User',
      email: `pg-test-${uniqueSuffix}@example.com`,
      passwordHash: 'hashed-password',
      role: 'USER',
    });
    createdUserIds.push(createdUser.id);

    const foundUser = await userRepo.findByEmail(createdUser.email);
    expect(foundUser?.id).toBe(createdUser.id);

    const createdEvent = await eventRepo.create({
      eventCode: `PG-${uniqueSuffix}`,
      name: 'Postgres Integration Event',
      venue: 'Test Arena',
      category: 'Tech',
      eventDate: new Date(Date.now() + 86400000),
      ticketPrice: 125.5,
      availableSeats: 50,
    });
    createdEventIds.push(createdEvent.id);

    const afterSeats = await eventRepo.addSeats(createdEvent.id, 10);
    expect(afterSeats?.availableSeats).toBe(60);
  });
});
