# Backend & Database Changes

Implement all of this in **Phase 2**, as a small set of Prisma migrations. Each migration that changes existing data includes a data-migration step so nothing already in the database is lost.

## 1. Schema changes (`backend/prisma/schema.prisma`)

### New models
```prisma
enum ReviewStatus { PENDING PUBLISHED HIDDEN }

model Category {
  id          String     @id @default(cuid())
  name        String
  slug        String     @unique
  description String?    // shown in the Explore-courses mega menu + catalog hero
  color       String     @default("#DCEAFB") // card tint: #DCEAFB | #FFF1D6 | #E9E4FB | #DDF1E6
  order       Int        @default(0)
  parentId    String?    // null = top-level category, set = sub-category
  parent      Category?  @relation("CategoryTree", fields: [parentId], references: [id], onDelete: Cascade)
  children    Category[] @relation("CategoryTree")
  courses     Course[]   @relation("CourseCategory")
  subCourses  Course[]   @relation("CourseSubCategory")
  createdAt   DateTime   @default(now())
  updatedAt   DateTime   @updatedAt
  @@index([parentId])
  @@map("categories")
}

model Instructor {
  id        String   @id @default(cuid())
  name      String
  title     String?  // e.g. "Leadership coach · 15 years in L&D"
  bio       String?
  photo     String?
  courses   Course[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  @@map("instructors")
}

model Module {
  id        String   @id @default(cuid())
  courseId  String
  title     String
  order     Int
  course    Course   @relation(fields: [courseId], references: [id], onDelete: Cascade)
  lessons   Lesson[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  @@index([courseId, order])
  @@map("modules")
}

model Review {
  id        String       @id @default(cuid())
  userId    String
  courseId  String
  rating    Int          // 1–5
  comment   String?
  status    ReviewStatus @default(PENDING)
  user      User         @relation(fields: [userId], references: [id], onDelete: Cascade)
  course    Course       @relation(fields: [courseId], references: [id], onDelete: Cascade)
  createdAt DateTime     @default(now())
  updatedAt DateTime     @updatedAt
  @@unique([userId, courseId])
  @@index([courseId, status])
  @@map("reviews")
}
```

### Changed models
**Course**
- add `categoryId String` → `Category @relation("CourseCategory")`
- add `subCategoryId String?` → `Category? @relation("CourseSubCategory")`
- add `instructorId String?` → `Instructor?` (optional — replaces required `instructor` text)
- add `compareAtPrice Float?` (shown struck-through; discount % derived)
- add `isFeatured Boolean @default(false)` + `featuredOrder Int?`
- add cached `ratingAvg Float @default(0)` and `ratingCount Int @default(0)` (recomputed when a review is published/hidden)
- add relations `modules Module[]`, `reviews Review[]`
- keep `duration` text for now; the UI also shows the total calculated from lesson durations
- **remove** (in a follow-up migration after data is copied) `category String` and `instructor String`

**Lesson**
- add `moduleId String` → `Module` (order stays per-module)
- add `durationMinutes Int?`

**Enrollment**
- add `lastLessonId String?`, `lastAccessedAt DateTime?` (powers "Pick up where you left off")

**User**
- add notification preferences: `notifyCourseUpdates Boolean @default(true)`, `notifyQuizResults Boolean @default(true)`, `notifyCertificates Boolean @default(true)`, `notifyMarketing Boolean @default(false)`
- add relation `reviews Review[]`

**Certificate**
- add `revokedAt DateTime?`, `revokedReason String?`
- change `certificateNumber` default to a readable format generated in the service: `ALL-{YYYY}-{6 digits}`

**Transaction**
- keep `currency` default `"USD"` (the platform is USD-only).

### Data migrations (same PR, run in order)
1. **Categories**: for each distinct `courses.category` string → create a top-level `Category` (slugified), then set `courses.categoryId`.
2. **Instructors**: for each distinct non-empty `courses.instructor` → create `Instructor`, set `courses.instructorId`.
3. **Modules**: for each course, create `Module { title: "Module 1", order: 1 }` and point all its lessons at it.
4. Then a second migration drops `courses.category` and `courses.instructor` and makes `lessons.moduleId` required.

## 2. API endpoints

Keep the existing route/controller/service structure (`routes/*.routes.ts` → `controllers` → `services`). Validate input (zod or the existing pattern). Public endpoints never expose unpublished content.

### Categories — `category.routes.ts` (new)
- `GET /api/categories` (public) — tree: top-level categories with `children`, published course counts, `description`, `color`
- `GET /api/categories/:slug` (public) — category + sub-categories + published courses (for catalog filters and mega menu "popular in")
- `POST /api/categories`, `PATCH /api/categories/:id`, `DELETE /api/categories/:id`, `PATCH /api/categories/reorder` (ADMIN)
- Deleting a category with courses → 409 with a helpful message

### Instructors — `instructor.routes.ts` (new)
- `GET /api/instructors` (ADMIN) with course count + average rating
- `POST`, `PATCH /:id`, `DELETE /:id` (ADMIN) — photo upload via existing upload middleware
- Deleting an instructor sets `instructorId = null` on their courses

### Courses (changes)
- `GET /api/courses` (public) — add query params: `category` (slug), `subCategory` (slug), `level`, `type`, `featured=true`, `minPrice`, `maxPrice`, `sort=popular|newest|price_asc|price_desc|rating`; return `compareAtPrice`, `ratingAvg`, `ratingCount`, `lessonCount`, category/sub names
- `GET /api/courses/:slug` (public) — include `category`, `subCategory`, optional `instructor` (name, title, bio, photo), `modules[]` → `lessons[]` (title, durationMinutes, hasQuiz — **no content URLs**), totals (modules, lessons, minutes), rating summary
- Admin create/update accepts `categoryId`, `subCategoryId`, `instructorId|null`, `compareAtPrice|null`, `isFeatured`, plus the existing rich-content arrays
- `PATCH /api/courses/:id/featured` (ADMIN) — toggle from the courses table star
- `GET /api/courses/admin` — add `category` filter; include `ratingAvg`, `isFeatured`, `compareAtPrice`, lesson count

### Modules & lessons (changes)
- `POST /api/courses/:courseId/modules`, `PATCH /api/modules/:id`, `DELETE /api/modules/:id` (ADMIN; delete only when empty or with `?cascade=true`)
- `PATCH /api/courses/:courseId/curriculum/reorder` (ADMIN) — body `{ modules: [{ id, order, lessons: [{ id, order }] }] }` (supports moving lessons between modules)
- Lesson create/update accepts `moduleId`, `durationMinutes`
- `GET /api/progress/course/:courseId` (learner) — return lessons grouped by module; also update `enrollment.lastLessonId/lastAccessedAt` when a lesson is opened (`PATCH /api/progress/lesson/:lessonId/view`)

### Reviews — `review.routes.ts` (new)
- `GET /api/courses/:courseId/reviews` (public) — PUBLISHED only, paginated
- `POST /api/courses/:courseId/reviews` (LEARNER, must be enrolled; one per course; creates PENDING)
- `GET /api/reviews/admin?status=` (ADMIN), `PATCH /api/reviews/:id` `{ status }` (ADMIN) → recompute course `ratingAvg/ratingCount`

### Learner
- `GET /api/enrollments/me/stats` — add `resume { courseId, courseTitle, thumbnail, lessonId, lessonTitle, lessonNumber, totalLessons, progress, minutesLeft }`, per-enrollment `lessonNumber/totalLessons`, and `recommended[]` (3 published courses from the learner's categories they aren't enrolled in, fallback: featured)
- `PATCH /api/users/me` (name, profileImage upload), `PATCH /api/users/me/password` (LOCAL only; 400 for Google users)
- `GET/PATCH /api/users/me/notifications`
- `GET /api/users/me/transactions` — purchase history (date, course, amount, currency, status, receipt URL if Stripe provides one)

### Certificates (fill in the empty certificate service/controller/routes)
- Issue automatically when an enrollment reaches 100% (existing completion logic) — generate a PDF (e.g. `pdfkit`) matching the mockup certificate and store `fileUrl`
- `GET /api/certificates/me` (LEARNER) · `GET /api/certificates/:id/download` (owner or ADMIN)
- `GET /api/certificates/verify/:number` (public — for the shareable link; hide revoked)
- `GET /api/certificates/admin?search=` · `POST /api/certificates` (manual issue) · `POST /api/certificates/:id/resend` · `PATCH /api/certificates/:id/revoke` (ADMIN)

### Admin dashboard
- `GET /api/courses/admin/stats` — add `revenueThisMonth`, `revenueLastMonth`, `newEnrollments` (+ paid/free split), `activeLearners30d`, `weeklyEnrollments[12] {weekStart, paid, free}`, `attention { draftCourses, pendingReviews, failedPayments, coursesWithoutImage }`, `topCourses[5] {enrolled, revenue, ratingAvg, completionRate}`, `recentEnrollments[5]`

### Enrollments & users (small additions)
- `GET /api/enrollments/admin` — add `course` filter, return `completedAt`, CSV export via `?format=csv`
- `GET /api/users` — add `role` tab filter counts, return `authProvider`, enrollment count

### Finance (fill in finance/payment stubs) — FINANCE and ADMIN, read-only
- `GET /api/finance/summary?year=` — revenue this month / YTD / YoY, transaction count, refunds
- `GET /api/finance/revenue/monthly?year=` · `GET /api/finance/revenue/by-course?year=`
- `GET /api/finance/transactions?status=&search=&from=&to=&page=` + `?format=csv`

## 3. Seed data
Update the seed (or add one) with: 6 categories + sub-categories, 4 instructors, 8 courses with thumbnails/modules/durations/compare-at prices, 3 featured, some reviews in each status — so every redesigned page has realistic content in development.


## Phase 9 — Paid checkout
Schema changes (Transaction: `orderRef`, `stripeCheckoutSessionId`, nullable `stripePaymentIntentId`, price snapshot, card + refund fields), env vars, the raw-body webhook mount and all `/api/payments/*` endpoints are specified in `phases/phase-9-paid-checkout.md` §1.

## Phase 9b — Refunds, access revocation and the Refund button (as built)
Refunds are complete: a refund made in the Stripe Dashboard or with the admin Refund button takes the same path and ends in the same database state.

**Stripe events (the webhook endpoint must be subscribed to exactly these).** `checkout.session.completed`, `checkout.session.expired`, `charge.refunded`, `refund.created`, `refund.updated`, `refund.failed`. Local development:
```
stripe listen --events checkout.session.completed,checkout.session.expired,charge.refunded,refund.created,refund.updated,refund.failed --forward-to localhost:5000/api/payments/webhook
```
The production endpoint (Phase 10) needs the same six events.

**Schema** (migration `20261014100000_refunds_ledger_and_revocation_source`): table `refunds` (one row per Stripe refund: `stripeRefundId` unique, `amount`, `currency`, `status` PENDING | SUCCEEDED | FAILED | CANCELED, Stripe's `reason`, `initiatedById` = the admin who pressed the button, `refundedAt` = when Stripe created the refund); `Transaction.amountRefunded`; `Certificate.revocationSource` MANUAL | REFUND; `TransactionReviewReason` gains `REFUND_FAILED`. The migration backfills legacy refunded transactions into the ledger and marks existing revocations MANUAL.

**Webhook (`services/refund.service.ts`, `processRefundEvent`).** All four refund events run one sync: take the payment intent from the event, read **all** refunds of it from Stripe, upsert the ledger, recompute `amountRefunded` (succeeded + pending count), and apply the result. Because it re-reads Stripe's current state, event order does not matter and a replay is harmless. The `stripe_events` marker, ledger, transaction, enrolment and certificate change in one Prisma transaction (a failure is a 500 so Stripe retries). A refund event for a payment we cannot find returns 500 if the event is under 10 minutes old (it may have beaten `checkout.session.completed`) and is otherwise recorded and ignored. The signature is verified and no `express.json()` precedes the webhook, as before.
- **Full refund** (`amountRefunded` ≥ amount paid): Transaction → `REFUNDED` + `refundedAt`; the enrolment this payment bought → `REFUNDED`; the learner's certificate is revoked (reason "Payment refunded", `revocationSource` REFUND).
- **Partial refund:** recorded and shown only. No change to access, status or certificate.
- **Failed or cancelled refund:** a refund that had counted as full is undone (Transaction back to `COMPLETED`, enrolment back to `PAID`, REFUND-sourced certificate restored); either way the transaction is flagged `REFUND_FAILED` (needs review: the customer has not been paid back).
- A refund only touches the enrolment its own payment bought (`enrollment.stripePaymentIntentId`), so refunding a duplicate payment, or an old purchase after a re-purchase, never removes access another payment gave. A refund of an unpaid or amount-mismatch transaction is ledgered but changes nothing else.
- Only REFUND-sourced certificate revocations are ever restored automatically (on re-purchase, failed refund or admin re-enrol). An admin's own (MANUAL) revocation is never undone by a payment.

**One access helper (`services/courseAccess.service.ts`).** `ACCESS_STATUSES = FREE | PAID | COMPLIMENTARY` is an allow-list (a status added later gives no access until listed). `getCourseAccess`, `hasCourseAccess`, `assertCourseAccess` and the Prisma `ACCESS_FILTER` are used by every gate. A refused refunded learner gets 403 with `code: COURSE_ACCESS_REFUNDED` and `courseSlug`. Gates converted: `getCourseLearningData`, `trackLessonView`, `markLessonComplete`, `assertModuleUnlocked`, `recomputeEnrollmentProgress`, `recomputeLessonsDoneAt`, `getQuizForLearner`, `startQuizAttempt`, `submitQuizAttempt` (this one had no enrolment check before), assessment intro / start / submit, `getResourceForDownload`, `generateInteractiveToken` (`serveInteractive` is token-based, so it is covered through it), `createReview`, `issueCertificateIfEligible`, `checkEnrollment` (reports not enrolled plus `refunded: true`), `getMyEnrollments`, the learner dashboard and resume queries, `createCheckoutSession`, `getSessionStatus` (new `refunded` status), `adminEnrollLearner`, `enrollInCourse`. Not gated on purpose: the learner's own attempt history, purchase history and receipts. **New learner-facing gate = use this helper, never a bare Enrollment lookup.**
- Counts use the same helper: public enrolment counts (cards, catalog, course page, categories), completion rates, dashboard totals and charts, user enrolment counts, and the admin Enrolments list, total and average completion exclude refunded enrolments. They appear under the Refunded filter. Delete guards (course delete) still count every row.

**Re-purchase and admin re-enrol.** A refunded learner can buy again: checkout reuses the refunded enrolment row (`paymentStatus` PAID with the new payment), the new payment is not flagged as a duplicate, lesson progress comes back and a REFUND-revoked certificate is restored; the old transaction stays `REFUNDED`. Admin "Enrol a learner" on a refunded learner flips the existing row to `COMPLIMENTARY` with `grantedById` (409 only if the learner already has access) and restores REFUND-revoked certificates. The dialog lists such a course as "Previously refunded".

**Refund button (`POST /api/finance/transactions/:id/refund`, ADMIN only).** Body `{ amount?, reason? }` (`amount` defaults to everything still refundable; `reason` is Stripe's `requested_by_customer | duplicate | fraudulent`). It only asks Stripe: it writes nothing to our database (the webhook does). Stripe idempotency key = transaction + amount + amount already refunded + ledger size, so a double click makes one refund. Only `COMPLETED` transactions with a payment intent and no `AMOUNT_MISMATCH` flag can be refunded (400 otherwise, with "Refund in Stripe" shown in the drawer for mismatches); a Stripe refusal becomes a 400 with Stripe's message. The admin id travels in the refund's metadata (`requestedBy`) so the ledger records who pressed the button. Finance sees the button disabled with "Ask an admin". The drawer shows "Refund requested", polls for up to a minute and updates when the webhook lands. `GET /api/finance/transactions/:id` returns `amountRefunded`, `refundableAmount` (null when the button does not apply) and the `refunds` list.

**Finance on the ledger.** Refund KPI, net revenue, monthly, by-course, the report export, the admin dashboard and legacy `/api/courses/admin/stats` read the `refunds` ledger by refund date (`refundedAt`), counting SUCCEEDED and PENDING refunds of transactions that were counted as payments (refunds of unpaid or mismatched payments are excluded). Partial refunds reduce revenue. The Refunded tab lists full refunds and is dated by refund date; list rows show the amount refunded on partly refunded orders. Top-course revenue is net of `amountRefunded`.

**Learner experience.** After a full refund the course leaves My courses and the dashboard; the player, quiz and assessment redirect to the course page with "Your access ended because this purchase was refunded."; the course page shows the buy card with "Your previous purchase was refunded"; purchase history keeps the Refunded pill, note and receipt. After a partial refund only "Partially refunded $X" appears (history, receipt modal, receipt PDF). No extra email is sent by us. Frontend helper: `lib/courseAccess.ts` (`redirectIfRefunded`).

**Tested (real Stripe test mode, real database).** Phase 9 webhook checks re-run (valid payment, replay, mismatch, duplicate, rollback 500, bad signature); refund webhook (full, partial then rest, replays, out-of-order, duplicate payment, unknown payment old/fresh, re-purchase, manual certificate untouched); real refund failure using Stripe's refund-failure test card (`pm_card_refundFail`: Stripe marks the refund succeeded and fails it about two minutes later with `refund.updated` then `refund.failed`): full failure restores access and certificate and flags `REFUND_FAILED`, partial failure only flags, manual revocation untouched; 26 access-gate checks over HTTP; refund endpoint over HTTP (roles, validation, idempotent double click, button writes nothing, webhook records admin, Stripe refusal, dashboard refund); finance figures against fixtures; learner and admin screens in the browser.

## Course archive & delete
- `CourseStatus` gains `ARCHIVED`. Archived courses are hidden from the catalogue, search, home page and mega menu (all public queries already filter `PUBLISHED`), cannot be enrolled in or bought, and `/courses/<slug>` returns 404. Enrolled learners keep full access to lessons, quizzes, assessments and certificates (nothing on the learner side filters by course status), and certificate verification keeps working.
- `PATCH /api/courses/:id/status` (ADMIN) validates the status; an archived course can only go back to `DRAFT` or `PUBLISHED`; archiving clears `isFeatured`. The edit form (`PUT /api/courses/:id`) cannot archive or unarchive.
- `DELETE /api/courses/:id` (ADMIN) hard-deletes a course only if it has no enrolments, no transactions (any status) and no certificates, otherwise 409 with a message suggesting archive. Checks and deletes run in one Serializable transaction, in child-before-parent order; uploaded files (thumbnail, lesson resources, interactive folders) are removed after commit and a file failure is only logged.
- Migration `20261009100000_course_archive_and_restrict_fks`: adds `ARCHIVED`; `Enrollment.course`, `Certificate.course` and `Transaction.course` change from `Cascade` to `Restrict`.
- `GET /api/courses/admin` excludes archived courses unless `status=ARCHIVED` is passed, and returns `_count.transactions` / `_count.certificates`; `GET /api/courses/admin/:id` returns the same counts.
- Public certificate page `/certificates/verify/[number]` (server-rendered, noindex, Open Graph tags) uses `GET /api/certificates/verify/:number`; it needs `NEXT_PUBLIC_SITE_URL` set in production so the Open Graph image URL is absolute.

## Phase 6 — Admin operations & finance (decisions as built)
- **Money rules (finance service, admin dashboard, legacy `/api/courses/admin/stats`).** A payment counts in the period it was paid (`paidAt`), a refund in the period it was refunded (the `refunds` ledger's `refundedAt`, see Phase 9b), never `createdAt` (a Transaction row exists for every checkout attempt). Gross = payments received, Refunds = refunds issued, **Net revenue (the headline) = gross − refunds**. The finance overview shows net as the headline and gross and refunds as separate KPIs; the monthly chart and revenue-by-course are net. Rows without a `paidAt` (none exist; they would pre-date Phase 9) are not counted. Month and year boundaries use the server's time zone.
- **Transactions list** (`GET /api/finance/transactions`): with no `status` it returns real payments only (`COMPLETED` + `REFUNDED`); `PENDING` and `FAILED` are requested explicitly and shown as "Pending" and "Abandoned" (an expired or unpaid checkout, not a card failure). Rows return only explicit fields (no receipt email or card details), `orderRef`, and `stripeId` = payment intent id, falling back to the checkout session id (nothing for rows still holding the `pending_<orderRef>` placeholder). Search matches learner, email, course, order reference, payment intent id and session id. The date range filters on `paidAt` (`createdAt` for pending and abandoned); a bare `YYYY-MM-DD` as "to" means the whole day.
- **CSV exports** (finance transactions, enrolments) go through `utils/csv.ts`, which prefixes cells starting with `= + - @` so a name like `=HYPERLINK(...)` can't run as a spreadsheet formula. The finance report export is built client-side with the same guard.
- **COMPLIMENTARY payment status.** Admin enrolment of a learner into a **paid** course creates an enrolment with `paymentStatus: COMPLIMENTARY` (free courses stay `FREE`). It has no Transaction and is never revenue; the dashboard's paid/free split counts it as not paid. Removing an enrolment never touches its Transaction (the payment record stays; refunds are done with the Refund button or in Stripe). Migration: adds the enum value only (no backfill needed: no existing PAID enrolment lacks a transaction).
- **Admin pickers** (enrol a learner, issue a certificate, enrolments course filter) are server-searched (`GET /api/users?role=LEARNER&search=`, `GET /api/courses/admin?status=ALL&search=`), with no 100-row cap. `status=ALL` on the admin course list includes ARCHIVED courses (no status = everything except archived).
- **Certificates:** `GET /api/certificates/me` and the owner's `GET /api/certificates/:id/download` exclude revoked certificates (404 for the owner; an ADMIN can still fetch the PDF). Revoke is validated (already revoked → 400, reason ≤ 500 characters). Admin list is paginated and returns a summary (valid, issued this month, revoked). The "Certificate template" button from the mockup is deliberately not built.
- **Users:** role and status values are validated; an admin can't change their own role or deactivate themselves, and the last active admin can't be demoted or deactivated. The last-admin check (ACTIVE users with the ADMIN role, excluding the one being changed) runs in the same Serializable transaction as the update, so two admins can't demote each other at once (the loser gets a retryable 409). The unused `/admin/users/[userId]/edit` placeholder was deleted (editing is a dialog on the list).
- **Reviews:** `GET /api/reviews/admin` is paginated and returns `summary { ratingAvg, published, pending }`; invalid status values return 400.
- **Finance area:** `/finance/*` uses the shared staff shell. FINANCE users get a Finance-only sidebar (and the pending-reviews call is skipped for them); ADMIN users see the full sidebar on the same pages. The dashboard "Needs attention" list has no failed-payments item, because abandoned checkouts are not failures.
- **Email HTML is escaped.** Every value interpolated into an email template (names, course titles, certificate numbers, the reset link) goes through the single `escapeHtml` helper in `utils/html.ts`. Any new email template must do the same.

## Phase 6b — Admin states (as built)
- `Transaction`: `reviewReason` enum `AMOUNT_MISMATCH | DUPLICATE_PAYMENT` (nullable), `reviewedAt`, `reviewedById`, plus `amountReceived` / `currencyReceived` (what Stripe reported on a mismatch). A row needs review while `reviewReason` is set and `reviewedAt` is null; reviewing keeps the reason as history. The stored status `FAILED` is shown everywhere as "Abandoned" (no new enum value).
- Webhook: an amount, currency or PaymentIntent mismatch does **not** enrol; the transaction stays `PENDING` (not revenue), is flagged `AMOUNT_MISMATCH`, and a later `checkout.session.expired` never turns it into Abandoned. A second paid session for a learner already enrolled completes, keeps the single enrolment and is flagged `DUPLICATE_PAYMENT`. Flag, event row and enrolment changes share one database transaction.
- `Enrollment.grantedById` (the admin who added a complimentary/free enrolment). Creating any enrolment (paid, free, complimentary) recalculates progress with the normal progress calculation, so lesson progress kept from a removed enrolment counts again.
- Removing an enrolment keeps lesson progress, quiz attempts, the certificate and the Transaction; it deletes module-assessment progress (passes, attempts, best score), so assessments must be retaken. Creating an enrolment (paid, free or complimentary) rebuilds each assessed module's "all lessons done" marker from the kept lesson progress and recalculates overall progress in the same transaction, so an assessment whose lessons are all done is unlocked straight away (tested: module 1 unlocked, module 2 gated).
- `Certificate.revokedById`; a reason is now required to revoke. The public verify endpoint returns `status: VALID | REVOKED`; a revoked result has the certificate number and course only (no learner name). "Issue manually" accepts an optional `issuedAt` (not in the future).
- **Reset and invite links are single-use.** One token per user is stored hashed (SHA-256) in `passwordResetToken`; a new reset or invite overwrites the old one, so only the latest link works. `resetPassword` claims the token and sets the password in one atomic `updateMany` (a concurrent second submit updates nothing and is rejected) and clears the token, so a used link, an expired link and a replaced link all fail with 400 "This link has expired or has already been used". `GET /api/auth/reset-password/validate?token=` (rate limited, returns only `{ valid }`) lets the reset page show a "Link expired" state with a link to request a new one instead of the form.
- Staff invites reuse the password-reset token (`passwordResetToken` / `passwordResetExpires`) with a 7-day expiry; `POST /api/users` without a password sends the invite. `POST /api/users/:id/password-reset` (ADMIN) sends a 30-minute reset email and is refused (400) for Google or inactive users.
- Finance endpoints (FINANCE + ADMIN): `GET /api/finance/transactions?status=ALL|COMPLETED|PENDING|REFUNDED|FAILED|NEEDS_REVIEW`, `GET /api/finance/transactions/counts`, `GET /api/finance/transactions/:id` (includes a `stripeDashboardUrl`, test-mode path when `STRIPE_SECRET_KEY` starts with `sk_test_`), `PATCH /api/finance/transactions/:id/review`, `GET /api/finance/transactions/:id/receipt.pdf`, `GET /api/finance/export?from&to&sections=summary,monthly,by-course` (one section = CSV, several = ZIP via `archiver`).
- `PATCH /api/quizzes/:quizId/questions/reorder` (ADMIN) takes `{ questionIds }`, the quiz's full list of question ids in the new order, and renumbers them in one transaction (409 if the list is not exactly the quiz's current questions). The quiz and assessment editors use it for drag-and-drop; it replaces the old single-step `PATCH /api/quizzes/questions/:id/move`, which has been removed.
- `GET /api/enrollments/admin` accepts `userId` and returns `grantedBy`; `GET /api/reviews/admin` returns per-status `summary.counts`.
- Full detail: `phases/phase-6b-admin-states.md`.

## Phase 10 checklist (production hardening)
- Production Node version must be >= 22.12 (archiver is ESM-only).
- Backend host must be a container/VM with >= 1 GB RAM (Chromium + local uploads); not serverless. Certificates render with headless Chromium: run `npx playwright-core install chromium` (and install its system libraries, e.g. `--with-deps` or a Playwright base image) at build/deploy, leave `CHROMIUM_EXECUTABLE_PATH` empty, set `CHROMIUM_NO_SANDBOX=true` only if the container runs as root. Certificates have no signatory by default; set `CERT_SIGNATORY_NAME` (plus optional `CERT_SIGNATORY_TITLE`, `CERT_SIGNATURE_PATH`) only when a real signatory and signature are ready. An optional endorsement slot is available via `CERT_ENDORSEMENT_TEXT` / `CERT_ENDORSEMENT_LOGO_PATH`. Embedded fonts cover Latin, Cyrillic, Greek and Vietnamese only.
- Production Stripe webhook endpoint (`/api/payments/webhook`) must be subscribed to exactly these events: `checkout.session.completed`, `checkout.session.expired`, `charge.refunded`, `refund.created`, `refund.updated`, `refund.failed`. Without the refund events, refunds do not revoke access. Use that endpoint's own signing secret as `STRIPE_WEBHOOK_SECRET`.
- Server-side page guards (see Known issues).
- **Automated tests in CI:** run `npm test` in `backend/` on every push and pull request (GitHub Actions) against a separate Neon CI branch, as a required check; see "Backend tests" in the root README for the steps.
- **Password reset does not end existing sessions:** a reset (or a role or status change) leaves already-issued JWTs valid until they expire. Add a per-user token version or `passwordChangedAt` check in `authenticate` (and answer 401 for older tokens) before launch.
- **Emails are now stored lower-case and looked up that way:** before deploying, run read-only against production: `select lower(email), count(*) from users group by 1 having count(*) > 1;` and `select id, role from users where email <> lower(btrim(email));`. Any rows would need a manual clean-up first, or those users could not sign in. Also `select id, role from users where password is not null and password not like '$2%';` (a password that is not a bcrypt hash).
- **Contact and reviews data (Phase 13):** decide retention for `contact_messages` and `review_events` (for example delete contact messages after 12 months). Replace the placeholder Terms and Privacy text in `frontend/src/content/legal/` with reviewed copy (the Privacy text already says contact form messages are stored to answer enquiries), the placeholder team on About, and the postal address and company number on Contact. Set `NEXT_PUBLIC_FAQ_URL` once an FAQ page exists. Set `app.set('trust proxy', 1)` (or the right hop count) so the per-IP limits on contact and certificate lookup see real addresses.
- Revoke existing sessions on password reset/change (`tokenVersion` on `User`, checked in `authenticate`). Also check the current JWT expiry and shorten it if long (today `JWT_EXPIRES_IN` falls back to 7 days when unset).
- Google Cloud: add the production origin (`https://<domain>`) to the OAuth client's authorised JavaScript origins.
- Google Auth Platform: switch the app from Testing to In production (basic scopes only, so no verification review; adding a logo triggers brand verification).
- Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `NEXT_PUBLIC_GOOGLE_CLIENT_ID` in the production environment (the secret in the host's secret store, backend only).
- Google account linking is read-only on the profile today; consider a real link/unlink action.
- After deploy, verify course/instructor thumbnails and Google avatars load on production (image hosts come from `NEXT_PUBLIC_API_URL` via `src/lib/imageHosts.ts`).
- **Certificates in production:** run `npm run certificates:backfill` once after deploying the migration (re-renders every old-design certificate). Persist `backend/uploads/certificates` on a volume (the stored PDFs, thumbnails and share images live there and are not regenerated automatically after a redeploy that loses the disk; the backfill with `-- --force` recreates them). Set `CERT_SIGNATORY_*` and `CERT_ENDORSEMENT_*` only when real ones exist. Check that `NEXT_PUBLIC_API_URL` is the public API address: `og:image` and the thumbnails are served from `<API>/api/certificates/verify/<number>/(thumbnail|share).png` and LinkedIn/Slack must be able to fetch them (test with the LinkedIn Post Inspector).
- **Certificate render queue is in-process:** with more than one backend instance each renders its own (a certificate is rendered once, by the instance that issued it, or on demand by whichever instance gets the first request for a missing file). If you move to several instances, move the queue to a job runner and the files to shared storage.
- `DATABASE_URL`: switch `sslmode=require` to `sslmode=verify-full` (pg v9 behaviour change warning).
- **Decide on email verification.** Nothing verifies email addresses today (no `emailVerified` field, no verify endpoint); the `verify-email` template and the welcome "With verification" variant exist but nothing sends them. Recommendation: verify at sign-up without blocking, and require it before a certificate is issued and before an email change takes effect; never at login or purchase. Existing users would need a grandfathering rule.
- **Email sending in production:** a transactional provider (Resend, Postmark, SES or SendGrid over SMTP works with the current code); a sender domain you control (e.g. `mail.yourdomain.com`) with `EMAIL_FROM`, `EMAIL_FROM_ALERTS`, `SUPPORT_EMAIL`; SPF and DKIM records from the provider plus a DMARC record (start at `p=none`); bounce and complaint handling and a monitored reply-to address; `EMAIL_ASSET_URL` (or `FRONTEND_URL/brand`) must serve the logo files publicly; `PUBLIC_API_URL` must be set or course images are left out of emails; `NEXT_PUBLIC_SUPPORT_EMAIL` and `NEXT_PUBLIC_CONTACT_EMAIL` for the contact page. The server refuses to start in production without `EMAIL_HOST`, `EMAIL_FROM` and `SUPPORT_EMAIL`.
- **Email retry and monitoring:** a failed email is retried 3 times in the moment and then left FAILED in `email_logs`; nothing retries it later. Add a sweeper on a job runner (not an in-process timer, which would double-send with several instances), alerting when FAILED rows appear, and a way to clear rows left PENDING if the process died mid-send.
- Run the manual email client matrix from the Phase 11 acceptance checklist (Gmail web/iOS/Android, Outlook desktop/Outlook.com/Mac, Apple Mail, light and dark): Outlook's VML button and the white logo in dark mode cannot be checked from Mailpit.

## Phase 12 — Certificate redesign (as built)
Brief: `phases/phase-12-certificate.md`; mockups: `mockups/Altitude Certificate.dc.html` (Turn 2 is the spec) and `mockups/CertThumb.dc.html`.
- **Renderer** (`backend/src/certificates/`): one HTML template, `renderCertificate(variant, data)` with variants `pdf | revoked | thumb | share`, headless Chromium through `playwright-core` (shared browser closed after 5 min idle, max 2 renders at once, isolated offline context, every non-`data:` request aborted, CSP). Fonts (Plus Jakarta Sans, Noto Sans: Latin, Cyrillic, Greek, Vietnamese), logo, QR (SVG) and optional images are inlined as data URIs. `npm run certificates:samples` renders the edge cases and checks them (one A4-landscape page, fonts embedded, selectable text, no network, escaping).
- **Data** (migration `20261016100000_certificate_snapshots_and_renders`): `Certificate` gets `recipientName` and `courseTitleSnapshot` (fixed at issue; backfilled from the learner and course), `designVersion` (1 = old pdfkit, 2 = new), `thumbnailUrl`, `shareImageUrl`, `renderError` and `renderAttentionAt`. The verify endpoint, lists and emails read the snapshot, so a later rename changes nothing until an admin presses **Regenerate**.
- **Pipeline** (`services/certificateRender.service.ts`): issuing (automatic or manual) snapshots the name and title, then queues the render in-process (one at a time, one retry). PDF, thumbnail and share image are written to temp files and renamed, then the row is updated. A missing file is rendered on demand (download or image request); the queue is also resumed 5 s after start-up for certificates that were never rendered.
- **Unsupported characters:** if the name or course title has characters no embedded font covers (CJK, Arabic, Hebrew, Thai, Devanagari, emoji), no PDF is produced. The certificate is created and verifies normally, is flagged (`renderError`), the learner sees "being prepared", the admin Certificates page shows a notice and a "Needs attention" badge (with a "Show them" filter), and every active **Admin** (not Finance, not the learner) gets one `certificate-attention` email per certificate. Fix the name, then **Regenerate**. To support another script, add its font to `assets/fonts` and re-run `scripts/copy-certificate-fonts.mjs`; the check follows the manifest.
- **Routes:** `GET /api/certificates/verify/:number/thumbnail.png` and `/share.png` (public; 404 when revoked or not rendered), `POST /api/certificates/:id/regenerate` (admin; re-snapshots name and title, re-renders with the current signatory, keeps number, issue date and verify link; 422 if the text is still unsupported). `GET /api/certificates/:id/download`: learners get their stored PDF (`Cache-Control: private, no-store`); for a revoked certificate learners get 404 and admins get a revoked copy made on demand (banner and watermark, `no-store`, never stored).
- **Certificate emails:** the issued and resend emails embed the rendered thumbnail as an inline CID attachment (no remote image, so it survives a later revocation and needs no public API address). The issued email is sent after the render finishes (from the render queue, once per certificate via the dedupe key); if no thumbnail exists yet it shows the text card instead of an image. A thumbnail over ~150 KB is re-rendered at 480 px; if still too big it is left out.
- **Frontend:** learner Certificates card (328 px thumbnail in a `#F3F7FC` well, Download PDF and a Share menu with LinkedIn and Copy link), verify page (480 px thumbnail beside the details; `og:title` "{name} completed {course}", `og:image` 1200x630, `twitter:card` `summary_large_image`; a revoked certificate has no `og:image` and the title "Certificate revoked"), admin preview with Regenerate, attention notice and "Download revoked copy".
- **Signatory and endorsement are optional and hidden by default:** set `CERT_SIGNATORY_NAME` (plus optional `CERT_SIGNATORY_TITLE`, `CERT_SIGNATURE_PATH`) to show a signatory; set `CERT_ENDORSEMENT_TEXT` and/or `CERT_ENDORSEMENT_LOGO_PATH` to show an "Endorsed by" line under the course title. No signature image ships in the repo.
- **Existing certificates:** `npm run certificates:backfill` (`-- --dry-run` to preview, `-- --force` to redo ones already on the new design) re-renders every design-1 certificate. Numbers, dates, verify links and the PDF path are unchanged; one that cannot be rendered keeps its old PDF and is flagged.
- **Print check still to do by hand:** print one certificate at 100% in colour and in greyscale (everything legible, 12 mm safe area, the QR scans from the paper and opens the verify page).

## Google sign-in (as built)
- **Flow.** The styled "Continue with Google" button (`components/auth/GoogleLoginButton.tsx`) uses `@react-oauth/google`'s `useGoogleLogin({ flow: 'auth-code' })`. The popup returns a one-time `code`, posted to `POST /api/auth/google` as `{ code }`. The server exchanges it with `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` and redirect_uri `postmessage`, then verifies the returned ID token (audience = the client id). Missing secret = 503 "Google sign-in is not configured" (and a startup warning if the id is set without the secret); a bad or expired code = 400.
- **Environment.** Backend: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (never in the browser). Frontend: `NEXT_PUBLIC_GOOGLE_CLIENT_ID` (same client id; empty hides every Google button). See `backend/.env.example` and `frontend/.env.example`.
- **Google Cloud Console.** OAuth client type Web application; authorised JavaScript origins `http://localhost:3000` (and the production origin); no redirect URIs (the popup code flow does not use them). Scopes are the library defaults `openid profile email` (non-sensitive, no Google verification review; in Testing mode add test users on the consent screen).
- **Matching.** By Google id first (the account's own email is never changed from Google's), then by email, case-insensitively. A stored Google id is never overwritten: the same email with a different Google account is a 403. Linking an existing account, and creating a new one, both require the token's `email_verified`; otherwise the person is told to sign in with their password. Linking is atomic (`googleId` set only where none is stored), leaves `authProvider` unchanged and sends the "Google sign-in was added" security email once per user (not in the original mockup; template `google-linked`). ADMIN and FINANCE accounts are still refused, as are inactive ones.
- **`authProvider` is not a capability flag.** It records how the account was created (a Google-created account is `GOOGLE`). Password tools depend on whether a password hash exists: forgot-password, the profile password change, admin-sent reset, the login message and promoting to staff all use `isGoogleOnly(user)` (`utils/authFlags.ts`: no hash and a Google id or `GOOGLE` provider). A password account that linked Google keeps every password tool. `/api/auth/me` and the admin user endpoints return `hasPassword` and `googleLinked` (never the hash or the Google id).
- **UI.** The button is on login, register and the guest enrol modal (desktop and mobile; it keeps the checkout or course-page redirect). The profile shows a read-only "Signed in with Google" status; link and unlink are not built.
- **Tested** with Google's two network calls stubbed (no real credentials) against the real database and Mailpit: new, repeat, renamed-email, verified and unverified linking, a different stored Google id, staff, inactive, three concurrent sign-ins, Google-only password tools, promotion rules. Not tested here: the real popup and code exchange (needs your client id and secret).

## Phase 11 — Transactional emails (as built)
Brief: `phases/phase-11-emails.md`; mockup: `mockups/Altitude Emails.dc.html`.

**Template system (`backend/src/emails/`).** `renderEmail(name, data)` returns `{ subject, html, text, from? }` for all 14 templates (and variants: welcome with/without verification, receipt with/without discount, enrolment free/complimentary, refund full/partial/**duplicate**, finance alert mismatch/duplicate/refund-failed). `blocks.ts` and `layout.ts` are ported from the mockup's `R`/`TX` renderers; `templates/*.ts` say what goes in the blocks; `samples.ts` has sample data. Escaping: copy is written with the `md` tag, so every interpolated value (names, course titles, notes) is escaped and cannot become bold text or a link; block renderers only accept `MdText`, and button and link targets must be http(s) or mailto. Subjects are forced onto one line. Dates are UK time ("14 Oct 2026, 09:42 BST"). Dev-only preview: `GET /api/dev/emails` (index), `/api/dev/emails/:name?variant=&format=text`, not mounted in production. `npm run emails:check` renders every template and variant and checks escaping with hostile names, clean plain text, safe links, subjects, masking and date formatting (no database or SMTP needed).

**Sending.** `utils/email.ts` (`sendEmail`) does the SMTP delivery: plain-text part required, Reply-To = `SUPPORT_EMAIL`, `secure` automatic for port 465 (or `EMAIL_SECURE`), login only when `EMAIL_USER` is set, connection timeouts, a console fallback when `EMAIL_HOST` is empty outside production, and a startup check (fatal in production). `emails/send.ts` (`sendTemplate` / `queueTemplate`) is what the app calls: it records each email in `email_logs` (recipient, template, dedupe key, status PENDING | SENT | FAILED, attempts, error, timestamps; **no subject or body**), makes up to 3 attempts with 1 s and 3 s backoff, and never throws, so a failing mail server cannot fail the action that caused the email. Emails that must go out once per event pass a `dedupeKey`; the key is claimed with `INSERT ... ON CONFLICT DO NOTHING` before sending, so replays and races send nothing. Emails are always queued **after** the database transaction has committed, never inside it; webhook-triggered ones are additionally protected by the `stripe_events` row (a replayed event never reaches the email step).

**What sends when** (all through `sendTemplate`):
- Password reset (self-service, sent in the background so response time does not reveal whether an account exists; admin-sent, 502 if it cannot be sent) and staff invite (an admin "reset" for staff who never set a password sends a fresh 7-day invite instead). Links are single use.
- Welcome on email sign-up, and on the first Google sign-in that creates the account only (linking Google to an existing account or signing in again sends nothing). Always the standard variant for now.
- Password changed after a reset link and after an in-app change (time and device); not for a first password (accepting an invite). Email changed: only an admin can change an email (learners cannot), notice to the OLD address with the new one masked. Account deactivated: only on a real ACTIVE to INACTIVE change, not on reactivation.
- Purchase receipt from the checkout webhook after commit, once per purchase (`purchase-receipt:<transactionId>`); none for a duplicate payment (finance is alerted instead). "Email me a copy" (`POST /api/payments/me/:id/email-receipt`, LEARNER, owner only, 10 per hour, 404 for anyone else's order) from a button in the receipt modal. Receipt and refund links point at the purchase history (`/learner/profile?tab=purchases&receipt=<id>`, which opens the receipt) because the PDF needs a signed-in session.
- Enrolment confirmation for free self-enrolment and admin-added (complimentary) access, including re-enrolling a refunded learner.
- Refund confirmation once per Stripe refund (`refund-confirmation:<refundId>`), the first time its ledger row is SUCCEEDED (never while PENDING). Variants: full (access ended), partial (keeps access), and **duplicate** ("Refund for your duplicate payment – {course}": charged twice, this charge refunded, access unaffected) whenever the refunded transaction was flagged `DUPLICATE_PAYMENT`, full or partial. Nothing is sent for a refund of an unpaid or amount-mismatch payment.
- Certificate issued, automatically and when an admin issues one manually; both respect the learner's "Certificates" notification preference. Certificate resend (always sent) carries the view, LinkedIn and verify links; a failed send is a 502, a revoked certificate a 409.
- Finance alerts (amount mismatch, duplicate payment, refund failed) to every active Admin and Finance user, plus `FINANCE_ALERT_EMAIL` if set, from `EMAIL_FROM_ALERTS`, once per transaction and reason (per refund for failures). "Open in admin" opens `/finance/transactions?order=<orderRef>` (the page opens that order's drawer). Never sent to learners.

**Notification preferences.** Only "Certificates" is honoured, so it is the only toggle shown on the profile. "Course updates", "Quiz results" and "New courses & offers" have no emails behind them, so they are hidden until those emails exist (the `notify*` columns and API fields are unchanged). Everything else is security or transactional and always sends.

**Not built / deviations from the brief.** Verification (field, endpoints, enforcement) is deferred (see Phase 10 checklist); the `verify-email` template and preview exist. No separate "Resend invite" action: the admin reset button sends the invite to a user who never set a password. The brief's `APP_URL` is not used (links use `FRONTEND_URL`); `EMAIL_ASSET_URL` defaults to `FRONTEND_URL/brand`. Course images are only included when an absolute URL can be built (`PUBLIC_API_URL`, or localhost in development).

**Tested** in Mailpit with real Stripe test refunds, replayed and duplicated webhook events and message counts (one receipt per purchase, one confirmation per succeeded refund, none for duplicates or pending refunds), plus an SMTP-down run (the webhook and every action still succeed; `email_logs` shows FAILED after 3 attempts). Not tested: real mail clients.

## Phase 13: UI completion (built)
Brief: `phases/phase-13-ui-completion.md`, section 8 is the backend spec; mockups: `mockups/Altitude UI Completion.dc.html` and the `P13*.dc.html` components.

**Migration `20261119100000_reviews_edit_moderation_and_contact`** (additive): `reviews` gains `pendingRating`, `pendingComment`, `pendingAt`, `declinedRating`, `declinedComment`, `editedAt`, `moderatedById`, `moderatedAt`; new `review_events` (history, with a JSON snapshot used by Undo) and `contact_messages`. Column names are camelCase like the rest of the schema.

- **Contact:** `POST /api/contact` (zod: name 1 to 100, email, one of five topics, message 20 to 2000). Hidden `website` honeypot: a filled field gets a normal-looking reference and nothing is sent or stored. 5 per IP per hour. Mail goes to `SUPPORT_EMAIL` with Reply-To set to the sender (`contact-message` template, `sendTemplate` now takes `replyTo`), then the row is stored, then the sender gets `contact-receipt`. The copy is capped at 3 per address per day so the form cannot be used to mail-bomb someone; the message still reaches support. If the support mail fails the request fails (503) and nothing is stored.
- **Certificate lookup:** `GET /api/certificates/lookup?number=` returns `{ number }` or 404, 30 per IP per minute.
- **Admin search and attention:** `GET /api/admin/search?q=&scope=` (ADMIN and FINANCE, q 2 to 100 characters, 4 per group plus totals, ILIKE with no trigram index yet) and `GET /api/admin/attention` (cached 30 s per role; the cache is cleared after any successful write, and `?fresh=1` bypasses it). Finance gets transactions and payments only. The dashboard's pending-review count now includes edits (shared `reviewWaitingWhere`).
- **Reviews** (all under `/api/reviews`, course-scoped ones on `/api/courses/:id/reviews`):
  - Learner: `GET /:courseId/reviews/mine` (`{ review, canReview, access, started }`, no moderation fields; the text is the waiting edit if any, otherwise the public version, so it matches the course rating; a hidden review shows the learner's latest text), `POST /:courseId/reviews`, `PATCH /api/reviews/:id`, `DELETE /api/reviews/:id` (hard delete, rating recalculated). Eligible = active access and at least one completed lesson (403 `not_eligible`; 409 if one exists). Rating whole 1 to 5, comment 20 to 1000 after trimming and stripping tags. Public lists show first name plus last initial.
  - Edits: a published or hidden review keeps its public columns and stores the edit in `pending*`; a hidden review stays hidden. A never-approved review is simply updated.
  - Admin: `GET /admin`, `GET /admin/:id` (detail with history and progress), `POST /admin/:id/status` (approve, hide, restore, replaces the old `PATCH /api/reviews/:id`), `POST /admin/:id/edit/publish`, `POST /admin/:id/edit/keep`, `POST /admin/:id/undo` (`{ eventId }`, newest event only, within 15 s). Admin routes live under `/api/reviews/admin`, not `/api/admin/reviews`.
  - `GET /api/reviews/summary` (public average and count, for the About page). `hasReview` and `canReview` are added to `/enrollments/me` and the dashboard stats. No review emails.
- **Course ratings:** `courseRating.service.ts` holds the only calculation (`recomputeCourseRating`, from PUBLISHED reviews). It runs after moderation, Undo, a learner deleting a review, `reset:learner -- --include-reviews`, and user deletion (`deleteUsersAndRecompute`; use it instead of `prisma.user.deleteMany`, because the cascade removes reviews without telling the course). `npm run ratings:recompute` repairs every course (dry run by default, `-- --confirm` to write).
- **Not built from the brief:** the `render_status`, `render_attempts` columns (the "certificates that failed" group uses the Phase 12 `renderError`); the FAQ card on Contact appears only when `NEXT_PUBLIC_FAQ_URL` is set because no FAQ page exists; "Become an instructor" and "Reviews" footer links (nothing behind them).
- **Deploy note:** per-IP limits need `app.set('trust proxy', ...)` behind a proxy, otherwise every visitor shares one address. Added to the Phase 10 checklist.

## Known issues (tracked, not fixed)
- **Financial records still cascade on user delete.** `Transaction.course`, `Enrollment.course` and `Certificate.course` are now `onDelete: Restrict` (see Course archive & delete), so a course can no longer wipe payment records. `Transaction.user` is still `Cascade`: deleting a user permanently deletes their transactions, including paid ones. Before go-live consider `onDelete: Restrict` or soft-deleting users.
- **Currency display is USD-only.** `PAYMENT_CURRENCY` controls what Stripe charges, but `formatPrice()` on the frontend is hard-coded to USD. Changing the currency needs a matching frontend change.
- **Course price columns are floats.** `Course.price` and `Course.compareAtPrice` are `Float`, unlike the Phase 9 `Transaction` money columns (`Decimal(10,2)`). Checkout converts with `Math.round(price * 100)` (currency-decimals aware) so float error cannot change the charge, and snapshots the result as Decimal. Converting the Course columns to `Decimal(10,2)` is deferred (it touches the admin course form, catalog filters/sort and every price read).
- **Archived course page returns 404 for enrolled learners' bookmarks.** `GET /api/courses/slug/:slug` only serves `PUBLISHED` courses, so `/courses/<slug>` is a 404 for everyone once a course is archived (or unpublished), including learners who are enrolled and still have full access via the learner dashboard and player. Consider a "no longer available" page, or serving the page to enrolled learners.
- **Server-side page guards are deferred to Phase 10.** Access to `/admin/*` and `/finance/*` pages is checked in the browser only (`RequireAuth`), because the session token lives in `localStorage` and so is invisible to the server; real server-side page guards (Next.js middleware) need httpOnly cookies. The data is safe regardless: every admin and finance API endpoint enforces its role (ADMIN, or FINANCE + ADMIN for `/api/finance`), so a non-staff visitor sees at most an empty page shell.
- **A revoked certificate can't be re-issued.** `Certificate` is unique per learner and course, so "Issue manually" returns 409 for a revoked one. Needs a "reissue" (or un-revoke) action and a design for it.
- **Admin dashboard has no failed-payments item**, by decision (see Phase 6).
- **Popular sort uses raw enrolment count including refunded.** The catalogue's "popular" sort and the admin dashboard's top-courses ordering use Prisma's relation-count ordering, which cannot be filtered, so refunded enrolments still count towards the order (the displayed counts exclude them). Fix needs a raw query or a denormalised count.
- **Interactive-content token gate not tested end to end (no interactive lesson in dev data).** `generateInteractiveToken` uses `hasCourseAccess` (covered by the access checks), but the route itself was not exercised for a refunded learner. Test it once an interactive lesson exists.
