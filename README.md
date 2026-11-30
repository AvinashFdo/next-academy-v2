# Altitude Learning Lab - LMS (On-Demand)

An online course marketplace where the general public can browse, purchase, and complete courses. Built with Next.js 16, Express, Prisma, and PostgreSQL.

## Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16 (App Router), TypeScript, Tailwind CSS v4, shadcn/ui v4 |
| Backend | Node.js, Express, TypeScript, Prisma v7, PostgreSQL (Neon) |
| Auth | JWT, Google OAuth (learners only), bcryptjs |
| Payments | Stripe (one-time course purchases) |
| Email | Nodemailer |
| File handling | Multer, adm-zip (H5P) |

## Project structure

```
next-academy-v2/
  frontend/    ← Next.js 16 App Router
  backend/     ← Node.js Express API
  README.md
  .gitignore
```

## Running locally

### Backend

```bash
cd backend
cp .env.example .env
# Fill in your environment variables
npm run dev
```

Backend runs on http://localhost:5000  
Health check: http://localhost:5000/api/health

### Frontend

```bash
cd frontend
cp .env.local.example .env.local
# Fill in your environment variables
npm run dev
```

Frontend runs on http://localhost:3000

## Backend tests

The backend has an automated suite (Vitest and Supertest) that covers money, security and the business rules. It talks to a real database, so it has its own rules.

```bash
cd backend
cp .env.test.example .env.test      # then put the TEST branch's DATABASE_URL in it
npm test                            # the whole suite, once
npm run test:watch                  # re-runs as you edit
npm run test:coverage               # same, with a coverage report (text, plus backend/coverage/)
npm run typecheck:tests             # type-checks the tests as well as the app
npm run test:stripe                 # opt-in: tests against the real Stripe test mode (needs STRIPE_TEST_SECRET_KEY)
```

**It only ever runs against the Neon test branch** named in `backend/.env.test` (which is gitignored). Before anything is imported, a guard refuses to run when `NODE_ENV` is not `test`, when the test database is the same Neon endpoint as `DATABASE_URL` in `backend/.env` (or in your shell), when a live Stripe key is present, or when `.env.test` is missing. `tests/setup/guard.test.ts` proves each refusal.

**Nothing leaves the machine.** Stripe calls are answered by an in-memory stand-in; webhooks are signed locally and verified by the real Stripe code; email goes to an in-memory transport; Google sign-in is stubbed; every other outgoing connection is blocked (the database and localhost are the only exceptions).

**Test data is tagged and removed.** Every row a test creates has a random `tst...` tag (users are `tst1234abcd-1@test.invalid`) and each file deletes only its own tagged rows afterwards. Anything left by a crashed run is swept at the start and end of the next run. Rows that were already in the branch are never touched, which is why the finance tests measure their own isolated data (the year 2003) rather than site-wide totals.

**Layout**

| Folder | What it holds |
|---|---|
| `tests/setup/` | the guard, network block, fake Stripe, mail capture, shared mocks, and tests of those |
| `tests/helpers/` | tagged factories and clean-up, purchase and refund helpers, the route lister |
| `tests/money/` | checkout, webhooks, refunds, finance figures, money emails, the price rule |
| `tests/security/` | the authorisation matrix, bad-input matrix, ownership, access gates, tokens, uploads, escaping, Google linking, rate limits |
| `tests/business/` | review moderation, certificates, admin lock-out rules |

**Adding a route.** `tests/security/authMatrix.test.ts` reads every route from the Express routers and fails if one is not listed in `tests/security/authMatrix.ts`. Decide who may call the new route (`public`, `authenticated`, a list of roles, or a special credential), add one line, and the matrix then checks it as a guest, a learner, finance and an admin. The bad-input test sends every body-taking route empty, wrong-typed and broken bodies and fails on any 5xx.

**A failing test is a finding.** Do not edit a test to make it pass: if it exposes a bug, report it and fix the code.

### Running them automatically (recommendation for Phase 10)

Run the suite on every push and pull request with GitHub Actions, and make it a required check before merging to `master`:

- Steps: check out, set up Node (the version in `.nvmrc` or `engines`), `npm ci` in `backend/`, `npm run prisma:generate`, `npm run typecheck:tests`, `npm test`.
- Database: create a **separate Neon branch for CI** (not the branch you use locally) and store its connection string as a repository secret, written to `backend/.env.test` at the start of the job. Prefer a branch created empty and migrated with `npx prisma migrate deploy`, so the "only active admin" rule is exercised too (it is skipped on a branch that holds copied real admins).
- Concurrency: set `concurrency: { group: backend-tests, cancel-in-progress: false }` so two runs never share the CI branch at once (the files share one database).
- Nothing else is needed as a secret: Stripe, email and Google are stubbed, and the other settings are fixed in `tests/setup/guard.ts`.
- Also run it nightly (`schedule:`) so a drift in the database or dependencies is noticed, and upload `backend/coverage/` as a build artefact.

## Environment variables

### Backend (`.env`)

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (Neon) |
| `JWT_SECRET` | Secret key for signing JWTs |
| `JWT_EXPIRES_IN` | Token expiry e.g. `7d` |
| `FRONTEND_URL` | Frontend URL for CORS e.g. `http://localhost:3000` |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `EMAIL_HOST` | SMTP host |
| `EMAIL_PORT` | SMTP port |
| `EMAIL_USER` | SMTP username |
| `EMAIL_PASS` | SMTP password |
| `EMAIL_FROM` | Sender address e.g. `noreply@nextacademy.com` |
| `STRIPE_SECRET_KEY` | Stripe secret key |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret |
| `NODE_ENV` | `development` or `production` |
| `PORT` | Server port (default `5000`) |

### Frontend (`.env.local`)

| Variable | Description |
|---|---|
| `NEXT_PUBLIC_API_URL` | Backend API URL e.g. `http://localhost:5000` |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Google OAuth client ID |

## User roles

- **LEARNER** — public registration, Google login, enroll and learn
- **ADMIN** — created by admin only, manages all platform content
- **FINANCE** — created by admin only, read-only revenue and transaction access

## Build phases

- [x] Phase 1 — Foundation (scaffolding, design system, schema)
- [x] Phase 2 — Database schema
- [x] Phase 3 — Backend foundation
- [x] Phase 4 — Auth system
- [x] Phase 5 — Public facing pages
- [x] Phase 6 — Course and lesson management
- [x] Phase 7 — Learner experience
- [x] Phase 8 — Certificates and emails
- [x] Phase 9 — Payments
- [x] Phase 10 — Finance dashboard
- [ ] Phase 11 — Production hardening
- [ ] Phase 12 - Testing
