# Session notes: backend test suite (19 Nov 2026)

Written so a fresh session can pick up cleanly. Nothing here is pushed.

## State of the repo
Everything is committed on `master`, working tree clean apart from this file. No test run is active (the last one, a full run with coverage, was stopped part-way and never finished). Your dev servers on 3000 and 5000 were not touched.

## What is committed

| Commit | What |
|---|---|
| `bc33731` | Test infrastructure: Vitest 5.1.0, Supertest 7.3.1, coverage-v8 5.1.0 (pinned exact), safety guard, network block, in-memory Stripe and mail, tagged factories and clean-up. `server.ts` split into `app.ts` (+ `MOUNTS`) and `server.ts`. `.env.test` is gitignored, `.env.test.example` added |
| `746da13` | **fix(money)** prices must not have more decimals than `PAYMENT_CURRENCY` allows (backend create and update, course form inline error) |
| `453081e` `adfe0a9` `9b2cdac` `a2e4689` | Money tests: checkout, webhook, refunds, finance figures (isolated year 2003), money emails. **149 tests, all green in a full run** |
| `3cebcc0` | **fix(security)** bad, forged or expired JWT now 401 (was 500); body-parser errors 413/400; production 5xx shows a fixed sentence only; categories, password change and reset, course create/update validate input (400); `/api/dev/emails` mounted only when `NODE_ENV === 'development'` |
| `113c597` `c70b617` `90c57b2` `9b21de2` | Security tests: authorisation matrix (144 routes x 4 actors, fails on any unlisted route), bad-input matrix (every body-taking route, never 5xx), ownership (IDOR), course access gates, reset and invite tokens, Google linking, escaping, redirects, path traversal, uploads, serve tokens |
| `a3eb2cc` | Business-rule tests: reviews, certificates, admin guards; real rate limits |
| `2c3ab93` | README "Backend tests" section and the CI recommendation (also a Phase 10 item in `backend-changes.md`) |

Also done earlier today: `ratings:recompute` (+ one recompute function everywhere), shared Select/DatePicker/Checkbox/Radio/Input addons.

## Update, 20 Nov 2026: findings fixed, one clean full run
All six findings and the refund-email observation were fixed, one commit each (`8cdc800` edit-user and email normalisation, `ec69e8c` lesson module, `98cb776` 404 for non-owners, `34084ce` JWT HS256, `7f5b9de` interactive token, `d91674b` certificate race, `5ca2178` refund-email decimals), plus `2e7479b` (Phase 10 items).

**Clean full run (`npm run test:coverage`, run alone):** 22 files, **660 passed, 1 skipped, 0 failed**, 531 s. The one skip is "two admins demoting each other", which needs a database whose only admins are the test's own (a fresh CI branch); the branch holds copied real admins.

**Coverage (money and security code paths):** statements 85.75%, branches 71.88%, functions 91.82%, lines 88.21%. Money: payment.service 87%, refund.service 92%, finance.service 81%, financeAlerts 91%, receipt.service 89%, purchaseEmails 76%, stripeEvents 67%, money.ts 100%. Security: auth.service 87%, courseAccess 95%, auth middleware 84%, jwt.ts 80%, files.ts 53% (the certificate-file clean-up helper is untested). HTML report: `backend/coverage/index.html`.

Still open: reset does not end existing sessions, and the emails-are-lower-case production check, both on the Phase 10 checklist; the opt-in `tests/stripe-live/` and the GitHub Actions workflow are not written.

The sections below are the earlier state, kept for history.

## Pending in the test suite
- **One clean full run has never completed.** Money (149 tests) passed as a full run. The security and business files were each run on their own and pass except the red tests below. Run `npm test` once, alone, from `backend/`, and read the totals.
- **Coverage report not produced.** Run `npm run test:coverage` after the clean run; report money and security code paths (the include list is in `vitest.config.mts`).
- Only one run may use the test database at a time (files share it). The stopped run may have left tagged `tst...` rows; the next run's start-up sweep removes them.
- Not written yet: opt-in `tests/stripe-live/` (empty on purpose), a GitHub Actions workflow (recommendation only, in the README).
- One test skips itself on this branch: "two admins demoting each other" (needs a database where the test's admins are the only admins, e.g. a fresh CI branch). The branch holds copied real admins.

## Findings, all awaiting your decision (the tests stay red until fixed)
1. **JWT algorithm not pinned.** `verifyToken` accepts HS384/HS512 tokens signed with the right secret. Not exploitable without the secret. Fix: pin `HS256` in `utils/jwt.ts`. Test: `errorHandling.test.ts`, "only the algorithm the app signs with".
2. **403 instead of 404 for someone else's id** (existence oracle): `GET /api/certificates/:id/download`, `POST /api/quizzes/attempts/:id/submit`, `PATCH /api/attempts/:id/answers`, `POST /api/attempts/:id/submit`. Receipts, checkout sessions, reviews and history already return 404. Test: `ownership.test.ts`.
3. **Interactive-content token gate** answers a plain 403 for a refunded learner without `code: COURSE_ACCESS_REFUNDED` (it uses `hasCourseAccess`, not `assertCourseAccess`). Test: `courseAccess.test.ts`, "a refunded learner is told why".
4. **`PUT /api/lessons/:id` can move a lesson into a module of a different course** (`moduleId` is whitelisted but not checked against the lesson's course). Test: `inputHandling.test.ts`.
5. **Simultaneous `issueCertificateIfEligible` calls throw** (unique constraint) instead of returning the existing certificate. Callers catch and log, so low impact. Test: `certificates.test.ts`.
6. **`PUT /api/users/:id` is a mass-assignment hole**: the body goes straight to Prisma, so an admin can set `role`, `status`, `password` (stored as plain text, not a hash), `googleId`, reset tokens, and so bypass the self-lockout and last-admin rules. Most serious of the six. Test: `adminGuards.test.ts` (2 tests).

Observations, not tested yet: refund emails divide by a fixed 100 (wrong for zero-decimal currencies such as JPY); staff and learner emails are not lower-cased or trimmed on create and update; a password reset does not end existing sessions (JWTs stay valid until they expire).

## Test-side corrections made along the way (all disclosed in the session)
The 1.005 price case (approved), a race on a queued receipt email, alert counts scoped to each test's own transaction, quoted CSV cells, over-broad needles in the HTML-escaping test, an invalid `%0d%0a` redirect expectation, and the interactive-serve access type in the matrix. No test was deleted or loosened to hide a defect.

## Next steps (suggested order)
1. Decide on the six findings. Suggested: fix 6 first, then 4, 2, 1, 3, 5, each as its own `fix(security)` commit, re-running the affected test file.
2. One clean `npm test`, alone. Then `npm run test:coverage` and report coverage for the money and security paths.
3. Review the observations above; add tests for the ones you want kept.
4. Phase 10: add the GitHub Actions workflow with a separate Neon CI branch (README has the steps).
