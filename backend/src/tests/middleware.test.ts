import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { seedAdmin } from '../db/seed';
import { errorHandler } from '../middleware/errorHandler';
import { InMemoryEventRepository, InMemoryUserRepository } from './helpers/inMemoryRepositories';

describe('Middleware, Health & Seed Safeguards', () => {
  it('returns 200 on GET /api/health', async () => {
    const app = createApp({
      userRepository: new InMemoryUserRepository(),
      eventRepository: new InMemoryEventRepository(),
    });

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'ok',
      service: 'event-ticket-booking-api',
    });
  });

  it('maps PostgreSQL unique and foreign-key errors and unexpected errors safely', async () => {
    const testApp = express();
    testApp.get('/dup', (_req, _res, next) => next({ code: '23505' }));
    testApp.get('/fk', (_req, _res, next) => next({ code: '23503' }));
    testApp.get('/boom', (_req, _res, next) => next(new Error('sensitive internal detail')));
    testApp.use(errorHandler);

    const dupRes = await request(testApp).get('/dup');
    expect(dupRes.status).toBe(409);

    const fkRes = await request(testApp).get('/fk');
    expect(fkRes.status).toBe(409);

    const boomRes = await request(testApp).get('/boom');
    expect(boomRes.status).toBe(500);
    expect(JSON.stringify(boomRes.body)).not.toContain('sensitive internal detail');
  });

  it('rejects seedAdmin when admin environment variables are missing', async () => {
    await expect(seedAdmin({})).rejects.toThrow(/Invalid admin seed environment variables/);
  });
});
