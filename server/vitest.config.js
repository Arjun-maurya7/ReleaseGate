import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    testTimeout: 15000,
    hookTimeout: 15000,
    pool: 'forks',
    poolOptions: {
      forks: {
        singleFork: true,
      },
    },
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'releasegate-test-jwt-secret-key-minimum-32-chars',
      MONGODB_URI_TEST: 'mongodb://127.0.0.1:27017/releasegate_test',
    },
  },
});
