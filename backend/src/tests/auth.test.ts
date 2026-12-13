import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { AuthService } from '../services/authService';
import { signAuthToken, signPasswordResetToken } from '../utils/jwt';
import { hashPassword } from '../utils/password';
import { InMemoryEventRepository, InMemoryUserRepository } from './helpers/inMemoryRepositories';

describe('Authentication Module', () => {
  let userRepository: InMemoryUserRepository;
  let eventRepository: InMemoryEventRepository;
  let authService: AuthService;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    userRepository = new InMemoryUserRepository();
    eventRepository = new InMemoryEventRepository();
    authService = new AuthService(userRepository);
    app = createApp({ userRepository, eventRepository });
  });

  describe('AuthService unit tests', () => {
    it('hashes password and defaults role to USER on register', async () => {
      const result = await authService.register({
        name: 'Alice',
        email: 'Alice@Example.com',
        password: 'StrongPassword1!',
      });

      expect(result.user.email).toBe('alice@example.com');
      expect(result.user.role).toBe('USER');
      expect('passwordHash' in result.user).toBe(false);

      const stored = await userRepository.findByEmail('alice@example.com');
      expect(stored).not.toBeNull();
      expect(stored?.passwordHash).not.toBe('StrongPassword1!');
    });

    it('rejects duplicate email registration', async () => {
      await authService.register({
        name: 'Alice',
        email: 'alice@example.com',
        password: 'StrongPassword1!',
      });

      await expect(
        authService.register({
          name: 'Alice Clone',
          email: 'ALICE@example.com',
          password: 'StrongPassword1!',
        }),
      ).rejects.toMatchObject({ statusCode: 409 });
    });
  });

  describe('POST /api/auth/register', () => {
    it('registers a user successfully with USER role and hides passwordHash', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'Jane Doe',
        email: 'jane@example.com',
        password: 'Password123!',
      });

      expect(res.status).toBe(201);
      expect(res.body.user).toMatchObject({
        name: 'Jane Doe',
        email: 'jane@example.com',
        role: 'USER',
      });
      expect(res.body.user.id).toBeTypeOf('string');
      expect(res.body.user.passwordHash).toBeUndefined();
      expect(res.body.token).toBeTypeOf('string');
    });

    it('rejects duplicate email with 409', async () => {
      await request(app).post('/api/auth/register').send({
        name: 'Jane Doe',
        email: 'jane@example.com',
        password: 'Password123!',
      });

      const res = await request(app).post('/api/auth/register').send({
        name: 'Jane Two',
        email: 'jane@example.com',
        password: 'Password123!',
      });

      expect(res.status).toBe(409);
      expect(res.body.error).toBeDefined();
    });

    it('rejects invalid email with 400', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'Jane Doe',
        email: 'not-an-email',
        password: 'Password123!',
      });

      expect(res.status).toBe(400);
    });

    it('rejects missing required fields with 400', async () => {
      const res = await request(app).post('/api/auth/register').send({
        email: 'jane@example.com',
      });

      expect(res.status).toBe(400);
    });

    it('rejects weak password with 400', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'Jane Doe',
        email: 'jane@example.com',
        password: '123',
      });

      expect(res.status).toBe(400);
    });

    it('blocks attempted public admin registration with 403', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'Attacker',
        email: 'attacker@example.com',
        password: 'Password123!',
        role: 'ADMIN',
      });

      expect(res.status).toBe(403);
      const stored = await userRepository.findByEmail('attacker@example.com');
      expect(stored).toBeNull();
    });
  });

  describe('POST /api/auth/login', () => {
    beforeEach(async () => {
      const passwordHash = await hashPassword('Password123!');
      await userRepository.create({
        name: 'Jane Doe',
        email: 'jane@example.com',
        passwordHash,
        role: 'USER',
      });
    });

    it('logs in successfully and returns JWT and safe user info', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: 'jane@example.com',
        password: 'Password123!',
      });

      expect(res.status).toBe(200);
      expect(res.body.token).toBeTypeOf('string');
      expect(res.body.user).toMatchObject({
        name: 'Jane Doe',
        email: 'jane@example.com',
        role: 'USER',
      });
      expect(res.body.user.passwordHash).toBeUndefined();
    });

    it('rejects incorrect password with 401', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: 'jane@example.com',
        password: 'WrongPassword123!',
      });

      expect(res.status).toBe(401);
    });

    it('rejects nonexistent user with 401', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: 'ghost@example.com',
        password: 'Password123!',
      });

      expect(res.status).toBe(401);
    });
  });

  describe('JWT & Role Authorization Middleware', () => {
    it('rejects missing JWT on protected endpoint with 401', async () => {
      const res = await request(app).get('/api/bookings/me');
      expect(res.status).toBe(401);
    });

    it('rejects invalid JWT on protected endpoint with 401', async () => {
      const res = await request(app)
        .get('/api/bookings/me')
        .set('Authorization', 'Bearer invalid.jwt.token');

      expect(res.status).toBe(401);
    });

    it('rejects USER role accessing ADMIN endpoint with 403', async () => {
      const userToken = signAuthToken({
        userId: 'user-1',
        email: 'user@example.com',
        role: 'USER',
      });

      const res = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          eventCode: 'EVT-001',
          name: 'Tech Summit',
          venue: 'Main Hall',
          category: 'Conference',
          eventDate: new Date(Date.now() + 86400000).toISOString(),
          ticketPrice: 99,
          availableSeats: 100,
        });

      expect(res.status).toBe(403);
    });
  });

  describe('Forgot & Reset Password', () => {
    it('returns generic 200 for both existing and unknown emails without exposing user existence', async () => {
      const passwordHash = await hashPassword('Password123!');
      await userRepository.create({
        name: 'Jane Doe',
        email: 'jane@example.com',
        passwordHash,
        role: 'USER',
      });

      const knownRes = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'JANE@example.com' });
      const unknownRes = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'nobody@example.com' });

      expect(knownRes.status).toBe(200);
      expect(unknownRes.status).toBe(200);
      expect(knownRes.body).toEqual(unknownRes.body);
      expect(knownRes.body.token).toBeUndefined();
    });

    it('rejects invalid email on forgot-password with 400', async () => {
      const res = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'not-an-email' });

      expect(res.status).toBe(400);
    });

    it('resets password with a valid single-use token and invalidates token reuse', async () => {
      const passwordHash = await hashPassword('OldPassword1!');
      const user = await userRepository.create({
        name: 'Jane Doe',
        email: 'jane@example.com',
        passwordHash,
        role: 'USER',
      });

      const resetToken = signPasswordResetToken(user);

      const resetRes = await request(app).post('/api/auth/reset-password').send({
        token: resetToken,
        password: 'NewPassword1!',
      });
      expect(resetRes.status).toBe(200);

      const oldLogin = await request(app).post('/api/auth/login').send({
        email: 'jane@example.com',
        password: 'OldPassword1!',
      });
      expect(oldLogin.status).toBe(401);

      const newLogin = await request(app).post('/api/auth/login').send({
        email: 'jane@example.com',
        password: 'NewPassword1!',
      });
      expect(newLogin.status).toBe(200);

      const reuseRes = await request(app).post('/api/auth/reset-password').send({
        token: resetToken,
        password: 'AnotherPassword1!',
      });
      expect(reuseRes.status).toBe(401);
    });

    it('rejects weak new password and invalid reset token', async () => {
      const passwordHash = await hashPassword('OldPassword1!');
      const user = await userRepository.create({
        name: 'Jane Doe',
        email: 'jane@example.com',
        passwordHash,
        role: 'USER',
      });
      const resetToken = signPasswordResetToken(user);

      const weakRes = await request(app).post('/api/auth/reset-password').send({
        token: resetToken,
        password: '123',
      });
      expect(weakRes.status).toBe(400);

      const badTokenRes = await request(app).post('/api/auth/reset-password').send({
        token: 'invalid.reset.token',
        password: 'NewPassword1!',
      });
      expect(badTokenRes.status).toBe(401);
    });

    it('returns resetToken in development mode for an existing email so the Password Change UI can proceed', async () => {
      const previousEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      try {
        const passwordHash = await hashPassword('OldPassword1!');
        await userRepository.create({
          name: 'Dev User',
          email: 'dev@example.com',
          passwordHash,
          role: 'USER',
        });

        const res = await request(app)
          .post('/api/auth/forgot-password')
          .send({ email: 'dev@example.com' });

        expect(res.status).toBe(200);
        expect(res.body.resetToken).toBeTypeOf('string');
      } finally {
        process.env.NODE_ENV = previousEnv;
      }
    });

    it('resets password directly by email without requiring a reset token', async () => {
      const passwordHash = await hashPassword('OldPassword1!');
      await userRepository.create({
        name: 'Direct User',
        email: 'direct@example.com',
        passwordHash,
        role: 'USER',
      });

      const res = await request(app).post('/api/auth/reset-password').send({
        email: 'direct@example.com',
        password: 'NewPassword1!',
      });
      expect(res.status).toBe(200);

      const loginRes = await request(app).post('/api/auth/login').send({
        email: 'direct@example.com',
        password: 'NewPassword1!',
      });
      expect(loginRes.status).toBe(200);

      const missingRes = await request(app).post('/api/auth/reset-password').send({
        email: 'missing@example.com',
        password: 'NewPassword1!',
      });
      expect(missingRes.status).toBe(404);
    });
  });
});
