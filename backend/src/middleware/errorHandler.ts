import { type NextFunction, type Request, type Response } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env';
import { AppError } from '../utils/errors';

interface PgErrorShape {
  code?: string;
  detail?: string;
}

const DB_CONNECTION_ERROR_CODES = new Set(['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', '57P01']);

function isDatabaseConnectionError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const candidate = err as { code?: unknown; errors?: unknown[] };
  if (typeof candidate.code === 'string' && DB_CONNECTION_ERROR_CODES.has(candidate.code)) {
    return true;
  }
  if (Array.isArray(candidate.errors)) {
    return candidate.errors.some((nested) => isDatabaseConnectionError(nested));
  }
  return false;
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Validation failed',
        details: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    });
    return;
  }

  if (err instanceof SyntaxError && 'status' in err) {
    res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body',
      },
    });
    return;
  }

  const pgErr = err as PgErrorShape | undefined;
  if (pgErr?.code === '23505') {
    res.status(409).json({
      error: {
        code: 'CONFLICT',
        message: 'A record with these unique details already exists',
      },
    });
    return;
  }
  if (pgErr?.code === '23503') {
    res.status(409).json({
      error: {
        code: 'FOREIGN_KEY_CONSTRAINT',
        message: 'Operation violates a referential integrity constraint',
      },
    });
    return;
  }

  if (isDatabaseConnectionError(err)) {
    res.status(503).json({
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database service is currently unavailable. Please verify PostgreSQL is running.',
      },
    });
    return;
  }

  if (env.NODE_ENV !== 'test') {
    console.error('Unhandled error:', err);
  }

  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred',
    },
  });
}
