import { defineConfig } from 'vitest/config';

/** The six services on a real Kafka and MongoDB, without gateway or website. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['e2e-inprocess/**/*.e2e.test.ts'],
    testTimeout: 60000,
    hookTimeout: 120000,
    // The files start the same services on the same ports
    fileParallelism: false,
    pool: 'forks'
  }
});
