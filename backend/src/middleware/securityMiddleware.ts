import { type NextFunction, type Request, type Response } from 'express';

/**
 * Sets defensive HTTP response headers for JSON API endpoints.
 */
export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  next();
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  enabled?: boolean;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

/**
 * Creates a lightweight in-memory fixed-window IP rate limiter for modular monolith deployments.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const { windowMs, maxRequests, enabled = true } = options;
  const buckets = new Map<string, RateBucket>();

  return (req: Request, res: Response, next: NextFunction): void => {
    if (!enabled) {
      next();
      return;
    }

    const now = Date.now();
    if (buckets.size > 1000) {
      for (const [key, bucket] of buckets.entries()) {
        if (bucket.resetAt <= now) {
          buckets.delete(key);
        }
      }
    }

    const clientKey = req.ip || req.socket.remoteAddress || 'unknown';
    const existing = buckets.get(clientKey);
    const activeBucket: RateBucket =
      existing && existing.resetAt > now ? existing : { count: 0, resetAt: now + windowMs };

    activeBucket.count += 1;
    buckets.set(clientKey, activeBucket);

    const remaining = Math.max(0, maxRequests - activeBucket.count);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(activeBucket.resetAt / 1000)));

    if (activeBucket.count > maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((activeBucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests. Please try again later.',
        },
      });
      return;
    }

    next();
  };
}
