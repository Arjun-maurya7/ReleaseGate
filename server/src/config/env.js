import dotenv from 'dotenv';

dotenv.config();

const parsePositiveInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test',
  port: parsePositiveInt(process.env.PORT, 5000),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  mongoUri:
    process.env.NODE_ENV === 'test'
      ? process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/releasegate_test'
      : process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/releasegate',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
  defaultMinSampleCount: parsePositiveInt(process.env.DEFAULT_MIN_SAMPLE_COUNT, 10),
  defaultObservationWindowMinutes: parsePositiveInt(
    process.env.DEFAULT_OBSERVATION_WINDOW_MINUTES,
    15
  ),
};

export const validateRequiredEnv = () => {
  if (!env.mongoUri) {
    throw new Error('Missing required environment variable: MONGODB_URI');
  }
  if (env.isProduction && (!env.jwtSecret || env.jwtSecret.length < 32)) {
    throw new Error(
      'In production, JWT_SECRET must be set and at least 32 characters long.'
    );
  }
};

export default env;
