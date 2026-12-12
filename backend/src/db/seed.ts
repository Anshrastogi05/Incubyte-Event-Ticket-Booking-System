import bcrypt from 'bcrypt';
import dotenv from 'dotenv';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { closeDb, getDb, type Database } from './index';
import { users } from './schema';

dotenv.config();

const seedEnvSchema = z.object({
  ADMIN_NAME: z.string().trim().min(2, 'ADMIN_NAME must be at least 2 characters'),
  ADMIN_EMAIL: z.string().trim().email('ADMIN_EMAIL must be a valid email address'),
  ADMIN_PASSWORD: z.string().min(8, 'ADMIN_PASSWORD must be at least 8 characters'),
});

export async function seedAdmin(
  envSource: NodeJS.ProcessEnv = process.env,
  dbOverride?: Database,
): Promise<void> {
  const parsed = seedEnvSchema.safeParse(envSource);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => issue.message).join('; ');
    throw new Error(`Invalid admin seed environment variables: ${details}`);
  }

  const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = parsed.data;
  const normalizedEmail = ADMIN_EMAIL.toLowerCase();

  const db = dbOverride ?? getDb();
  const existing = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (existing.length > 0) {
    console.info(`Admin seed skipped: user with email ${normalizedEmail} already exists.`);
    return;
  }

  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);

  await db.insert(users).values({
    name: ADMIN_NAME,
    email: normalizedEmail,
    passwordHash,
    role: 'ADMIN',
  });

  console.info(`Seeded ADMIN user: ${normalizedEmail}`);
}

if (require.main === module) {
  seedAdmin()
    .then(async () => {
      await closeDb();
      process.exit(0);
    })
    .catch(async (error: unknown) => {
      console.error('Admin seed failed:', error instanceof Error ? error.message : error);
      await closeDb();
      process.exit(1);
    });
}
