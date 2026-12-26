import dotenv from 'dotenv';

dotenv.config();

const parsePositiveInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

/**
 * Pure configuration builder so production fail-fast rules are independently testable.
 */
export const buildEnvConfig = (rawEnv = process.env) => {
  const nodeEnv = rawEnv.NODE_ENV || 'development';
  const isProduction = nodeEnv === 'production';
  const isTest = nodeEnv === 'test';

  // Production must explicitly supply MONGODB_URI (never silently fall back to localhost).
  let mongoUri = rawEnv.MONGODB_URI || '';
  if (isTest) {
    mongoUri = rawEnv.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/releasegate_test';
  } else if (!isProduction && !mongoUri) {
    mongoUri = 'mongodb://127.0.0.1:27017/releasegate';
  }

  return {
    nodeEnv,
    isProduction,
    isTest,
    port: parsePositiveInt(rawEnv.PORT, 5000),
    clientOrigin: rawEnv.CLIENT_ORIGIN || 'http://localhost:5173',
    mongoUri,
    jwtSecret: rawEnv.JWT_SECRET || '',
    jwtExpiresIn: rawEnv.JWT_EXPIRES_IN || '1d',
    authRateLimitWindowMs: parsePositiveInt(
      rawEnv.AUTH_RATE_LIMIT_WINDOW_MS,
      15 * 60 * 1000
    ),
    authRateLimitMax: parsePositiveInt(
      rawEnv.AUTH_RATE_LIMIT_MAX,
      isProduction ? 15 : 100
    ),
    defaultMinSampleCount: parsePositiveInt(rawEnv.DEFAULT_MIN_SAMPLE_COUNT, 10),
    defaultObservationWindowMinutes: parsePositiveInt(
      rawEnv.DEFAULT_OBSERVATION_WINDOW_MINUTES,
      15
    ),
  };
};

export const validateRequiredEnv = (config = env) => {
  if (!config.mongoUri) {
    throw new Error(
      config.isProduction
        ? 'In production, MONGODB_URI must be explicitly configured (no localhost fallback).'
        : 'Missing required environment variable: MONGODB_URI'
    );
  }
  if (config.isProduction && (!config.jwtSecret || config.jwtSecret.length < 32)) {
    throw new Error(
      'In production, JWT_SECRET must be set and at least 32 characters long.'
    );
  }
};

const env = buildEnvConfig(process.env);

export default env;
