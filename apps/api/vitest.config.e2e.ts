import 'dotenv/config';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    testTimeout: 20000,
    fileParallelism: false, // test files share one database: run them one at a time
    env: {
      DATABASE_URL: process.env.DATABASE_URL_TEST ?? 'postgresql://revenueai:revenueai@localhost:55101/billing_test',      
    },
  },
});