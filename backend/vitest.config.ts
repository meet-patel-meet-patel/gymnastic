import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20_000,
    hookTimeout: 20_000,
    // Several suites exercise rate limits; keep files isolated so counters never leak between them.
    pool: 'forks',
  },
});
