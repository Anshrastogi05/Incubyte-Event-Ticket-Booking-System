import { randomUUID } from 'node:crypto';
import { desc } from 'drizzle-orm';
import { type Database } from '../db';
import { activityLogs, type ActivityLogRow } from '../db/schema';
import {
  type ActivityLogRecord,
  type CreateActivityLogInput,
  type IActivityLogRepository,
} from './types';

function mapActivityRow(row: ActivityLogRow): ActivityLogRecord {
  return {
    id: row.id,
    actionType: row.actionType,
    actorId: row.actorId,
    eventId: row.eventId,
    bookingId: row.bookingId,
    summary: row.summary,
    createdAt: row.createdAt,
  };
}

export class PgActivityLogRepository implements IActivityLogRepository {
  constructor(private readonly db: Database) {}

  async record(input: CreateActivityLogInput): Promise<ActivityLogRecord> {
    const [row] = await this.db
      .insert(activityLogs)
      .values({
        actionType: input.actionType,
        actorId: input.actorId ?? null,
        eventId: input.eventId ?? null,
        bookingId: input.bookingId ?? null,
        summary: input.summary,
      })
      .returning();

    return mapActivityRow(row);
  }

  async findRecent(limit = 25): Promise<ActivityLogRecord[]> {
    const rows = await this.db
      .select()
      .from(activityLogs)
      .orderBy(desc(activityLogs.createdAt))
      .limit(limit);

    return rows.map(mapActivityRow);
  }
}

export class MemoryActivityLogRepository implements IActivityLogRepository {
  private readonly items: ActivityLogRecord[] = [];

  async record(input: CreateActivityLogInput): Promise<ActivityLogRecord> {
    const entry: ActivityLogRecord = {
      id: randomUUID(),
      actionType: input.actionType,
      actorId: input.actorId ?? null,
      eventId: input.eventId ?? null,
      bookingId: input.bookingId ?? null,
      summary: input.summary,
      createdAt: new Date(),
    };
    this.items.push(entry);
    return { ...entry };
  }

  async findRecent(limit = 25): Promise<ActivityLogRecord[]> {
    return [...this.items]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit)
      .map((item) => ({ ...item }));
  }
}
