import { defineConfig } from 'vitest/config';

// Opt-in tests that talk to the REAL Stripe test mode API: `npm run test:stripe`.
// They are not part of `npm test` and need STRIPE_TEST_SECRET_KEY (an sk_test_ key) in the
// environment. They still run against the Neon test branch only (same guard).
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/stripe-live/**/*.test.ts'],
    setupFiles: ['tests/setup/env.ts'],
    fileParallelism: false,
    passWithNoTests: true,
    testTimeout: 60_000,
    env: { NODE_ENV: 'test' },
  },
});
