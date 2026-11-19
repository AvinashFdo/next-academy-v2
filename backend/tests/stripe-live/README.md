Opt-in tests against the real Stripe test mode API (`npm run test:stripe`). Empty on purpose:
add a test here only for something a stub cannot prove. Needs `STRIPE_TEST_SECRET_KEY` (sk_test_)
in the environment. Never part of `npm test`.
