# Phase 2 — Backend & Database

**Goal:** every data change the new design needs, done once. Frontend untouched except updating TypeScript types/API calls that break.

## Do
Implement everything in `handoff/backend-changes.md`:
1. Prisma schema changes + data migrations (categories, instructors, modules — in that order), then the cleanup migration that drops `courses.category` / `courses.instructor`.
2. New route/controller/service files: `category`, `instructor`, `module`, `review`; fill in `certificate`, `finance`, `payment` stubs.
3. Changes to existing course, lesson, progress, enrollment and user endpoints.
4. Currency is USD everywhere: Stripe charges, `transactions.currency` default `"USD"`, finance reports. Rename brand strings in emails (`utils/email.ts`) and certificate PDFs to Altitude Learning Lab (use the vertical logo on the certificate).
5. Certificate PDF generation + readable certificate numbers.
6. Seed script with realistic demo content.

## Rules
- Back up the Neon database (branch or dump) before running migrations.
- Keep existing endpoints backward-compatible where the old frontend still calls them, until the phase that replaces that page.
- Role checks: ADMIN for all admin endpoints; FINANCE + ADMIN for finance; LEARNER for learner endpoints.
- Update `SECURITY_AUDIT.md` notes if new upload or public endpoints are added.

## Acceptance checklist
- [ ] `prisma migrate dev` runs cleanly on a copy of production data; no data lost (courses keep category + instructor via new relations; lessons are in "Module 1")
- [ ] Backend builds; typecheck passes
- [ ] Hit each new endpoint (Postman/Thunder Client or a quick script) — list results in the PR
- [ ] Seed produces 6 categories, 4 instructors, 8 courses with modules, featured flags, reviews
