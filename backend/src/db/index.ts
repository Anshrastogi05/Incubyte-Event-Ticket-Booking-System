import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { env } from '../config/env';
import * as schema from './schema';

export type Database = NodePgDatabase<typeof schema>;

let pool: Pool | null = null;
let dbInstance: Database | null = null;

export function resolvePgSslOption(
  connectionString: string,
): { rejectUnauthorized: boolean } | undefined {
  if (process.env.DATABASE_SSL === 'false') {
    return undefined;
  }
  if (
    process.env.DATABASE_SSL === 'true' ||
    connectionString.includes('sslmode=require') ||
    connectionString.includes('.render.com')
  ) {
    return { rejectUnauthorized: false };
  }
  return undefined;
}

export function createDbPool(connectionString?: string): Pool {
  const url = connectionString ?? env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL environment variable is required to connect to PostgreSQL.');
  }
  return new Pool({
    connectionString: url,
    ssl: resolvePgSslOption(url),
  });
}

export function getDb(connectionString?: string): Database {
  if (dbInstance && !connectionString) {
    return dbInstance;
  }

  const targetPool = connectionString ? createDbPool(connectionString) : (pool ??= createDbPool());
  const db = drizzle(targetPool, { schema });

  if (!connectionString) {
    dbInstance = db;
  }

  return db;
}

export async function closeDb(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
    dbInstance = null;
  }
}
