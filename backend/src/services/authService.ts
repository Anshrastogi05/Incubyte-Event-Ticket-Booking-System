import { env } from '../config/env';
import { type IUserRepository, type UserRecord, type UserRole } from '../repositories/types';
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from '../utils/errors';
import {
  decodePasswordResetTokenUserId,
  signAuthToken,
  signPasswordResetToken,
  verifyPasswordResetToken,
} from '../utils/jwt';
import { hashPassword, verifyPassword } from '../utils/password';

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: Date;
}

export interface AuthResult {
  user: SafeUser;
  token: string;
}

export function toSafeUser(user: UserRecord): SafeUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export class AuthService {
  constructor(private readonly userRepository: IUserRepository) {}

  async register(input: {
    name: string;
    email: string;
    password: string;
    role?: string;
  }): Promise<AuthResult> {
    if (input.role !== undefined && input.role !== 'USER') {
      throw new ForbiddenError('Public registration as ADMIN is not allowed');
    }

    const normalizedEmail = input.email.trim().toLowerCase();
    const existing = await this.userRepository.findByEmail(normalizedEmail);
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const passwordHash = await hashPassword(input.password);
    const created = await this.userRepository.create({
      name: input.name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: 'USER',
    });

    const token = signAuthToken({
      userId: created.id,
      email: created.email,
      role: created.role,
    });

    return {
      user: toSafeUser(created),
      token,
    };
  }

  async login(input: { email: string; password: string }): Promise<AuthResult> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.userRepository.findByEmail(normalizedEmail);

    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const isValid = await verifyPassword(input.password, user.passwordHash);
    if (!isValid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const token = signAuthToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    return {
      user: toSafeUser(user),
      token,
    };
  }

  async forgotPassword(email: string): Promise<{ message: string; resetToken?: string }> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.userRepository.findByEmail(normalizedEmail);
    const message =
      'If an account with that email exists, a password reset link has been generated.';

    const isDevelopment = (process.env.NODE_ENV ?? env.NODE_ENV) === 'development';
    if (user && isDevelopment) {
      const resetToken = signPasswordResetToken(user);
      const resetUrl = `${env.CORS_ORIGIN}/reset-password?token=${encodeURIComponent(resetToken)}`;
      console.info(`[Password Reset] ${user.email}: ${resetUrl}`);
      return { message, resetToken };
    }

    return { message };
  }

  async resetPassword(input: {
    token?: string;
    email?: string;
    password: string;
  }): Promise<{ message: string }> {
    let targetUser = null;

    if (input.token) {
      const userId = decodePasswordResetTokenUserId(input.token);
      targetUser = await this.userRepository.findById(userId);
      if (!targetUser) {
        throw new UnauthorizedError('Invalid or expired password reset token');
      }
      verifyPasswordResetToken(input.token, targetUser.passwordHash);
    } else if (input.email) {
      targetUser = await this.userRepository.findByEmail(input.email.trim().toLowerCase());
      if (!targetUser) {
        throw new NotFoundError('Account not found for that email address');
      }
    } else {
      throw new UnauthorizedError('Email or reset token is required');
    }

    const newPasswordHash = await hashPassword(input.password);
    const updated = await this.userRepository.updatePassword(targetUser.id, newPasswordHash);
    if (!updated) {
      throw new NotFoundError('Account not found');
    }

    return {
      message: 'Password has been reset successfully.',
    };
  }
}
