import { defineConfig } from 'vitest/config';

// Dedicated configuration for real PostgreSQL concurrency/race tests.
// Intentionally omits tests/setup-env.ts so DATABASE_URL never falls back to file:./dev.db.
export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    fileParallelism: false,
    testTimeout: 120_000,
    hookTimeout: 180_000,
    include: ['tests/pg-race-guard.test.ts', 'tests/pg-race.test.ts', 'tests/pg-booking-e2e.test.ts'],
  },
});
