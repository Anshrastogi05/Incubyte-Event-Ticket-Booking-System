import bcrypt from 'bcrypt';
import dotenv from 'dotenv';
import { and, eq, gte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { closeDb, getDb, type Database } from './index';
import { bookings, events, users } from './schema';
import { seedAdmin } from './seed';
import { generateSyntheticDataset, validateSyntheticDataset } from './syntheticData';

dotenv.config();

const syntheticPasswordSchema = z
  .string()
  .min(8, 'SYNTHETIC_USER_PASSWORD must be at least 8 characters');

export interface SeedSyntheticOptions {
  db?: Database;
  envSource?: NodeJS.ProcessEnv;
  referenceDate?: Date;
  namespace?: string;
}

export interface SeedSyntheticResult {
  usersInserted: number;
  eventsInserted: number;
  bookingsInserted: number;
}

export async function seedSyntheticData(
  options: SeedSyntheticOptions = {},
): Promise<SeedSyntheticResult> {
  const envSource = options.envSource ?? process.env;
  const nodeEnv = envSource.NODE_ENV ?? 'development';

  if (nodeEnv === 'production') {
    throw new Error('Synthetic seed script cannot be run in production environment.');
  }

  const db = options.db ?? getDb();

  // Reuse admin seeding (requires ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD from env)
  await seedAdmin(envSource, db);

  const syntheticPassword = syntheticPasswordSchema.parse(
    envSource.SYNTHETIC_USER_PASSWORD ?? 'DemoUser!2026',
  );
  const passwordHash = await bcrypt.hash(syntheticPassword, 10);

  const dataset = generateSyntheticDataset({
    referenceDate: options.referenceDate ?? new Date(),
    namespace: options.namespace,
  });
  validateSyntheticDataset(dataset);

  return db.transaction(async (tx) => {
    let usersInserted = 0;
    let eventsInserted = 0;
    let bookingsInserted = 0;

    const userIdByEmail = new Map<string, string>();
    for (const spec of dataset.users) {
      const normalizedEmail = spec.email.toLowerCase();
      const [existing] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);

      if (existing) {
        userIdByEmail.set(normalizedEmail, existing.id);
        continue;
      }

      const [inserted] = await tx
        .insert(users)
        .values({
          id: spec.id,
          name: spec.name,
          email: normalizedEmail,
          passwordHash,
          role: 'USER',
        })
        .returning({ id: users.id });

      userIdByEmail.set(normalizedEmail, inserted.id);
      usersInserted += 1;
    }

    const eventByCode = new Map<string, { id: string; ticketPrice: number }>();
    for (const spec of dataset.events) {
      const [existing] = await tx
        .select({ id: events.id, ticketPrice: events.ticketPrice })
        .from(events)
        .where(eq(events.eventCode, spec.eventCode))
        .limit(1);

      if (existing) {
        eventByCode.set(spec.eventCode, {
          id: existing.id,
          ticketPrice: Number(existing.ticketPrice),
        });
        continue;
      }

      const [inserted] = await tx
        .insert(events)
        .values({
          id: spec.id,
          eventCode: spec.eventCode,
          name: spec.name,
          description: spec.description,
          venue: spec.venue,
          category: spec.category,
          eventDate: spec.eventDate,
          ticketPrice: spec.ticketPrice.toFixed(2),
          availableSeats: spec.totalSeats,
        })
        .returning({ id: events.id, ticketPrice: events.ticketPrice });

      eventByCode.set(spec.eventCode, {
        id: inserted.id,
        ticketPrice: Number(inserted.ticketPrice),
      });
      eventsInserted += 1;
    }

    for (const spec of dataset.bookings) {
      const [existing] = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(eq(bookings.id, spec.id))
        .limit(1);

      if (existing) {
        continue;
      }

      const userId = userIdByEmail.get(spec.userEmail.toLowerCase());
      const evt = eventByCode.get(spec.eventCode);
      if (!userId || !evt) {
        throw new Error(`Missing user or event reference for synthetic booking ${spec.id}`);
      }

      let unitPrice = evt.ticketPrice;
      if (spec.status === 'CONFIRMED') {
        const [updatedEvent] = await tx
          .update(events)
          .set({
            availableSeats: sql`${events.availableSeats} - ${spec.tickets}`,
          })
          .where(and(eq(events.id, evt.id), gte(events.availableSeats, spec.tickets)))
          .returning({ ticketPrice: events.ticketPrice });

        if (!updatedEvent) {
          throw new Error(`Insufficient seats while seeding synthetic booking ${spec.id}`);
        }
        unitPrice = Number(updatedEvent.ticketPrice);
      }

      const totalPrice = Number((unitPrice * spec.tickets).toFixed(2));
      await tx.insert(bookings).values({
        id: spec.id,
        userId,
        eventId: evt.id,
        tickets: spec.tickets,
        totalPrice: totalPrice.toFixed(2),
        bookingDate: spec.bookingDate,
        status: spec.status,
      });

      bookingsInserted += 1;
    }

    return { usersInserted, eventsInserted, bookingsInserted };
  });
}

if (require.main === module) {
  seedSyntheticData()
    .then(async (result) => {
      console.info(
        `Synthetic seed complete: usersInserted=${result.usersInserted}, eventsInserted=${result.eventsInserted}, bookingsInserted=${result.bookingsInserted}`,
      );
      await closeDb();
      process.exit(0);
    })
    .catch(async (error: unknown) => {
      console.error('Synthetic seed failed:', error instanceof Error ? error.message : error);
      await closeDb();
      process.exit(1);
    });
}
