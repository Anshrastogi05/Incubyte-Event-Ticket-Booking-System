import path from 'node:path';
import dotenv from 'dotenv';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { closeDb, getDb } from './index';

dotenv.config();

async function runMigrations(): Promise<void> {
  const migrationsFolder = path.resolve(process.cwd(), 'src', 'db', 'migrations');
  const db = getDb();
  await migrate(db, { migrationsFolder });
  console.info(`Applied Drizzle migrations from ${migrationsFolder}`);
}

runMigrations()
  .then(async () => {
    await closeDb();
    process.exit(0);
  })
  .catch(async (error: unknown) => {
    console.error('Migration failed:', error instanceof Error ? error.message : error);
    await closeDb();
    process.exit(1);
  });

