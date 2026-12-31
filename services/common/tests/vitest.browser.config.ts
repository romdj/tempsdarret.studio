import { defineConfig } from 'vitest/config';

/** The website in a real browser, on the gateway and all services. Needs docker, for the gateway. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['e2e-browser/**/*.e2e.test.ts'],
    testTimeout: 120000,
    hookTimeout: 180000,
    fileParallelism: false,
    pool: 'forks'
  }
});
