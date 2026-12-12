import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import { type UserRecord, type UserRole } from '../repositories/types';
import { UnauthorizedError } from './errors';

export interface AuthTokenPayload {
  userId: string;
  email: string;
  role: UserRole;
}

interface PasswordResetTokenPayload {
  userId: string;
  email: string;
  purpose: 'password-reset';
}

function getResetSecret(passwordHash: string): string {
  return `${env.JWT_SECRET}:${passwordHash}`;
}

export function signAuthToken(payload: AuthTokenPayload): string {
  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  };
  return jwt.sign(payload, env.JWT_SECRET, options);
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    if (
      typeof decoded !== 'object' ||
      decoded === null ||
      typeof decoded.userId !== 'string' ||
      typeof decoded.email !== 'string' ||
      (decoded.role !== 'USER' && decoded.role !== 'ADMIN')
    ) {
      throw new UnauthorizedError('Invalid authentication token payload');
    }

    return {
      userId: decoded.userId,
      email: decoded.email,
      role: decoded.role,
    };
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      throw error;
    }
    throw new UnauthorizedError('Invalid or expired authentication token');
  }
}

export function signPasswordResetToken(user: Pick<UserRecord, 'id' | 'email' | 'passwordHash'>): string {
  const payload: PasswordResetTokenPayload = {
    userId: user.id,
    email: user.email,
    purpose: 'password-reset',
  };
  return jwt.sign(payload, getResetSecret(user.passwordHash), { expiresIn: '15m' });
}

export function decodePasswordResetTokenUserId(token: string): string {
  const decoded = jwt.decode(token);
  if (
    typeof decoded !== 'object' ||
    decoded === null ||
    typeof decoded.userId !== 'string' ||
    decoded.purpose !== 'password-reset'
  ) {
    throw new UnauthorizedError('Invalid or expired password reset token');
  }
  return decoded.userId;
}

export function verifyPasswordResetToken(
  token: string,
  currentPasswordHash: string,
): { userId: string; email: string } {
  try {
    const decoded = jwt.verify(token, getResetSecret(currentPasswordHash));
    if (
      typeof decoded !== 'object' ||
      decoded === null ||
      typeof decoded.userId !== 'string' ||
      typeof decoded.email !== 'string' ||
      decoded.purpose !== 'password-reset'
    ) {
      throw new UnauthorizedError('Invalid or expired password reset token');
    }

    return {
      userId: decoded.userId,
      email: decoded.email,
    };
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      throw error;
    }
    throw new UnauthorizedError('Invalid or expired password reset token');
  }
}
