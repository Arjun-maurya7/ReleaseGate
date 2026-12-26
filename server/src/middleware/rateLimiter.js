import { rateLimit } from 'express-rate-limit';
import env from '../config/env.js';

/**
 * Factory for authentication rate limiters (login & registration).
 * Returns normalized 429 JSON matching the API error contract.
 */
export const createAuthRateLimiter = ({
  windowMs = env.authRateLimitWindowMs,
  max = env.authRateLimitMax,
  skip = () => env.isTest,
} = {}) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'TOO_MANY_REQUESTS',
          message:
            'Too many authentication attempts. Please wait before trying again.',
        },
      });
    },
  });

export const authRateLimiter = createAuthRateLimiter();
