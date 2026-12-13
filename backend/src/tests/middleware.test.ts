import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { env, loadEnv } from '../config/env';
import { resolvePgSslOption } from '../db';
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

  it('maps PostgreSQL unique and foreign-key errors (including wrapped cause) safely', async () => {
    const testApp = express();
    testApp.get('/dup', (_req, _res, next) => next({ code: '23505' }));
    testApp.get('/fk', (_req, _res, next) => next({ cause: { code: '23503' } }));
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

  it('maps database connection refused AggregateError to 503 without leaking details', async () => {
    const testApp = express();
    testApp.get('/db-down', (_req, _res, next) => {
      const connErr = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), {
        code: 'ECONNREFUSED',
      });
      next(new AggregateError([connErr], 'ECONNREFUSED'));
    });
    testApp.use(errorHandler);

    const res = await request(testApp).get('/db-down');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
  });

  it('rejects seedAdmin when admin environment variables are missing', async () => {
    await expect(seedAdmin({})).rejects.toThrow(/Invalid admin seed environment variables/);
  });

  it('sets HTTP security headers and disables x-powered-by', async () => {
    const app = createApp({
      userRepository: new InMemoryUserRepository(),
      eventRepository: new InMemoryEventRepository(),
    });

    const res = await request(app).get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['cross-origin-resource-policy']).toBe('same-site');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
  });

  it('enforces auth rate limiting when enabled and returns 429 with Retry-After', async () => {
    const app = createApp({
      userRepository: new InMemoryUserRepository(),
      eventRepository: new InMemoryEventRepository(),
      enableRateLimit: true,
      authRateLimitMax: 2,
    });

    const first = await request(app).post('/api/auth/forgot-password').send({ email: 'a@example.com' });
    const second = await request(app).post('/api/auth/forgot-password').send({ email: 'b@example.com' });
    const third = await request(app).post('/api/auth/forgot-password').send({ email: 'c@example.com' });

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(third.status).toBe(429);
    expect(third.headers['retry-after']).toBeDefined();
    expect(third.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  it('requires explicit strong JWT_SECRET and DATABASE_URL in production mode', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        PORT: '5000',
      }),
    ).toThrow();

    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://user:pass@127.0.0.1:5432/prod',
        JWT_SECRET: 'dev-only-jwt-secret-change-in-production',
      }),
    ).toThrow();

    const validProd = loadEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://user:pass@127.0.0.1:5432/prod',
      JWT_SECRET: 'prod-secret-key-at-least-32-characters-long',
    });
    expect(validProd.NODE_ENV).toBe('production');
  });

  it('rejects expired and malformed JWT tokens cleanly with 401', async () => {
    const app = createApp({
      userRepository: new InMemoryUserRepository(),
      eventRepository: new InMemoryEventRepository(),
    });

    const expiredToken = jwt.sign(
      { userId: 'u-1', email: 'u1@example.com', role: 'USER' },
      env.JWT_SECRET,
      { expiresIn: '-5s' },
    );

    const expiredRes = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expiredRes.status).toBe(401);

    const badSchemeRes = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', 'Token abc');
    expect(badSchemeRes.status).toBe(401);
  });

  it('supports comma-separated CORS_ORIGIN allowlist for Vercel + Render frontends and blocks unknown origins', async () => {
    const app = createApp({
      userRepository: new InMemoryUserRepository(),
      eventRepository: new InMemoryEventRepository(),
      corsOrigin: 'https://events-app.vercel.app, https://events-web.onrender.com',
    });

    const vercelRes = await request(app)
      .get('/api/health')
      .set('Origin', 'https://events-app.vercel.app');
    expect(vercelRes.headers['access-control-allow-origin']).toBe('https://events-app.vercel.app');

    const renderRes = await request(app)
      .get('/api/health')
      .set('Origin', 'https://events-web.onrender.com');
    expect(renderRes.headers['access-control-allow-origin']).toBe('https://events-web.onrender.com');

    const blockedRes = await request(app)
      .get('/api/health')
      .set('Origin', 'https://untrusted-origin.example');
    expect(blockedRes.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('enables PostgreSQL SSL for Render/sslmode hosts without breaking local hosts', () => {
    expect(resolvePgSslOption('postgresql://postgres:pass@127.0.0.1:5432/db')).toBeUndefined();
    expect(resolvePgSslOption('postgresql://postgres:pass@postgres:5432/db')).toBeUndefined();
    expect(
      resolvePgSslOption('postgresql://user:pass@dpg-123.oregon-postgres.render.com/db'),
    ).toEqual({ rejectUnauthorized: false });
    expect(resolvePgSslOption('postgresql://user:pass@host:5432/db?sslmode=require')).toEqual({
      rejectUnauthorized: false,
    });
  });
});
