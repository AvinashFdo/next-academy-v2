import { defineConfig } from 'vitest/config';

// Backend test suite. Tests run only against the Neon test branch in .env.test (see
// tests/setup/guard.ts). Files run one at a time because they share that one database.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/stripe-live/**', 'node_modules/**'],
    globalSetup: ['tests/setup/global.ts'],
    setupFiles: ['tests/setup/env.ts', 'tests/setup/mocks.ts'],
    pool: 'forks',
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    teardownTimeout: 5_000,
    env: { NODE_ENV: 'test' },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: [
        'src/services/payment.service.ts',
        'src/services/refund.service.ts',
        'src/services/finance.service.ts',
        'src/services/stripeEvents.ts',
        'src/services/financeAlerts.ts',
        'src/services/purchaseEmails.ts',
        'src/services/receipt.service.ts',
        'src/services/courseAccess.service.ts',
        'src/services/auth.service.ts',
        'src/middlewares/**',
        'src/utils/money.ts',
        'src/utils/files.ts',
        'src/utils/html.ts',
        'src/utils/jwt.ts',
        'src/controllers/payment.controller.ts',
        'src/controllers/finance.controller.ts',
      ],
    },
  },
});
