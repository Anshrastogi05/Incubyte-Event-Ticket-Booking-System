import { type IUserRepository, type UserRecord, type UserRole } from '../repositories/types';
import { ConflictError, ForbiddenError, UnauthorizedError } from '../utils/errors';
import { signAuthToken } from '../utils/jwt';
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
}
