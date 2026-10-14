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

## Phase 9b — Refund webhook + access revocation (REQUIRED before go-live)
Phase 9 deliberately ships **without** refund handling: no `charge.refunded` handler and no access-revocation changes. Until 9b is done, a refund issued in the Stripe Dashboard does **not** change the Transaction or remove the learner's access, so this must be completed before real payments are taken.

Scope for 9b:
- Handle `charge.refunded` (full refund): Transaction → `REFUNDED` + `refundedAt`; Enrollment → `paymentStatus: REFUNDED`. Same atomic pattern as the other handlers (the `stripe_events` row is inserted in the same Prisma transaction).
- Add **one shared access helper** (e.g. `assertCourseAccess(userId, courseId)` / `hasCourseAccess`) that treats a missing enrolment and an enrolment with `paymentStatus` in (`REFUNDED`, `FAILED`) as "no access", and route **every** course-access gate through it instead of each checking `Enrollment` existence on its own. Gates to convert: `getCourseLearningData`, `trackLessonView`, `markLessonComplete`, `assertModuleUnlocked`, `getQuizForLearner`, `startQuizAttempt`, assessment intro/start/submit, `getResourceForDownload`, interactive-content token/serve, and `checkEnrollment` (`/api/enrollments/check/:courseId`).
- Frontend: refunded enrolments behave as not enrolled (enrol card, dashboard, player guard); purchase history already shows the Refunded pill and refund note.

## Course archive & delete
- `CourseStatus` gains `ARCHIVED`. Archived courses are hidden from the catalogue, search, home page and mega menu (all public queries already filter `PUBLISHED`), cannot be enrolled in or bought, and `/courses/<slug>` returns 404. Enrolled learners keep full access to lessons, quizzes, assessments and certificates (nothing on the learner side filters by course status), and certificate verification keeps working.
- `PATCH /api/courses/:id/status` (ADMIN) validates the status; an archived course can only go back to `DRAFT` or `PUBLISHED`; archiving clears `isFeatured`. The edit form (`PUT /api/courses/:id`) cannot archive or unarchive.
- `DELETE /api/courses/:id` (ADMIN) hard-deletes a course only if it has no enrolments, no transactions (any status) and no certificates, otherwise 409 with a message suggesting archive. Checks and deletes run in one Serializable transaction, in child-before-parent order; uploaded files (thumbnail, lesson resources, interactive folders) are removed after commit and a file failure is only logged.
- Migration `20261009100000_course_archive_and_restrict_fks`: adds `ARCHIVED`; `Enrollment.course`, `Certificate.course` and `Transaction.course` change from `Cascade` to `Restrict`.
- `GET /api/courses/admin` excludes archived courses unless `status=ARCHIVED` is passed, and returns `_count.transactions` / `_count.certificates`; `GET /api/courses/admin/:id` returns the same counts.
- Public certificate page `/certificates/verify/[number]` (server-rendered, noindex, Open Graph tags) uses `GET /api/certificates/verify/:number`; it needs `NEXT_PUBLIC_SITE_URL` set in production so the Open Graph image URL is absolute.

## Phase 6 — Admin operations & finance (decisions as built)
- **Money rules (finance service, admin dashboard, legacy `/api/courses/admin/stats`).** A payment counts in the period it was paid (`paidAt`), a refund in the period it was refunded (`refundedAt`), never `createdAt` (a Transaction row exists for every checkout attempt). Gross = payments received, Refunds = refunds issued, **Net revenue (the headline) = gross − refunds**. The finance overview shows net as the headline and gross and refunds as separate KPIs; the monthly chart and revenue-by-course are net. Rows without a `paidAt` (none exist; they would pre-date Phase 9) are not counted. Month and year boundaries use the server's time zone.
- **Transactions list** (`GET /api/finance/transactions`): with no `status` it returns real payments only (`COMPLETED` + `REFUNDED`); `PENDING` and `FAILED` are requested explicitly and shown as "Pending" and "Abandoned" (an expired or unpaid checkout, not a card failure). Rows return only explicit fields (no receipt email or card details), `orderRef`, and `stripeId` = payment intent id, falling back to the checkout session id (nothing for rows still holding the `pending_<orderRef>` placeholder). Search matches learner, email, course, order reference, payment intent id and session id. The date range filters on `paidAt` (`createdAt` for pending and abandoned); a bare `YYYY-MM-DD` as "to" means the whole day.
- **CSV exports** (finance transactions, enrolments) go through `utils/csv.ts`, which prefixes cells starting with `= + - @` so a name like `=HYPERLINK(...)` can't run as a spreadsheet formula. The finance report export is built client-side with the same guard.
- **COMPLIMENTARY payment status.** Admin enrolment of a learner into a **paid** course creates an enrolment with `paymentStatus: COMPLIMENTARY` (free courses stay `FREE`). It has no Transaction and is never revenue; the dashboard's paid/free split counts it as not paid. Removing an enrolment never touches its Transaction (the payment record stays; refunds are done in Stripe). Migration: adds the enum value only (no backfill needed: no existing PAID enrolment lacks a transaction).
- **Admin pickers** (enrol a learner, issue a certificate, enrolments course filter) are server-searched (`GET /api/users?role=LEARNER&search=`, `GET /api/courses/admin?status=ALL&search=`), with no 100-row cap. `status=ALL` on the admin course list includes ARCHIVED courses (no status = everything except archived).
- **Certificates:** `GET /api/certificates/me` and the owner's `GET /api/certificates/:id/download` exclude revoked certificates (404 for the owner; an ADMIN can still fetch the PDF). Revoke is validated (already revoked → 400, reason ≤ 500 characters). Admin list is paginated and returns a summary (valid, issued this month, revoked). The "Certificate template" button from the mockup is deliberately not built.
- **Users:** role and status values are validated; an admin can't change their own role or deactivate themselves, and the last active admin can't be demoted or deactivated. The last-admin check (ACTIVE users with the ADMIN role, excluding the one being changed) runs in the same Serializable transaction as the update, so two admins can't demote each other at once (the loser gets a retryable 409). The unused `/admin/users/[userId]/edit` placeholder was deleted (editing is a dialog on the list).
- **Reviews:** `GET /api/reviews/admin` is paginated and returns `summary { ratingAvg, published, pending }`; invalid status values return 400.
- **Finance area:** `/finance/*` uses the shared staff shell. FINANCE users get a Finance-only sidebar (and the pending-reviews call is skipped for them); ADMIN users see the full sidebar on the same pages. The dashboard "Needs attention" list has no failed-payments item, because abandoned checkouts are not failures.
- **Email HTML is escaped.** Every value interpolated into an email template (names, course titles, certificate numbers, the reset link) goes through the single `escapeHtml` helper in `utils/html.ts`. Any new email template must do the same.
- Phase 9b note: the shared access helper should treat `COMPLIMENTARY` (like `PAID`) as having access.

## Phase 6b — Admin states (as built)
- `Transaction`: `reviewReason` enum `AMOUNT_MISMATCH | DUPLICATE_PAYMENT` (nullable), `reviewedAt`, `reviewedById`, plus `amountReceived` / `currencyReceived` (what Stripe reported on a mismatch). A row needs review while `reviewReason` is set and `reviewedAt` is null; reviewing keeps the reason as history. The stored status `FAILED` is shown everywhere as "Abandoned" (no new enum value).
- Webhook: an amount, currency or PaymentIntent mismatch does **not** enrol; the transaction stays `PENDING` (not revenue), is flagged `AMOUNT_MISMATCH`, and a later `checkout.session.expired` never turns it into Abandoned. A second paid session for a learner already enrolled completes, keeps the single enrolment and is flagged `DUPLICATE_PAYMENT`. Flag, event row and enrolment changes share one database transaction.
- `Enrollment.grantedById` (the admin who added a complimentary/free enrolment). Creating any enrolment (paid, free, complimentary) recalculates progress with the normal progress calculation, so lesson progress kept from a removed enrolment counts again.
- Removing an enrolment keeps lesson progress, quiz attempts, the certificate and the Transaction; it deletes module-assessment progress (passes, attempts, best score), so assessments must be retaken. Creating an enrolment (paid, free or complimentary) rebuilds each assessed module's "all lessons done" marker from the kept lesson progress and recalculates overall progress in the same transaction, so an assessment whose lessons are all done is unlocked straight away (tested: module 1 unlocked, module 2 gated).
- `Certificate.revokedById`; a reason is now required to revoke. The public verify endpoint returns `status: VALID | REVOKED`; a revoked result has the certificate number and course only (no learner name). "Issue manually" accepts an optional `issuedAt` (not in the future).
- Staff invites reuse the password-reset token (`passwordResetToken` / `passwordResetExpires`) with a 7-day expiry; `POST /api/users` without a password sends the invite. `POST /api/users/:id/password-reset` (ADMIN) sends a 30-minute reset email and is refused (400) for Google or inactive users.
- Finance endpoints (FINANCE + ADMIN): `GET /api/finance/transactions?status=ALL|COMPLETED|PENDING|REFUNDED|FAILED|NEEDS_REVIEW`, `GET /api/finance/transactions/counts`, `GET /api/finance/transactions/:id` (includes a `stripeDashboardUrl`, test-mode path when `STRIPE_SECRET_KEY` starts with `sk_test_`), `PATCH /api/finance/transactions/:id/review`, `GET /api/finance/transactions/:id/receipt.pdf`, `GET /api/finance/export?from&to&sections=summary,monthly,by-course` (one section = CSV, several = ZIP via `archiver`).
- `PATCH /api/quizzes/:quizId/questions/reorder` (ADMIN) takes `{ questionIds }`, the quiz's full list of question ids in the new order, and renumbers them in one transaction (409 if the list is not exactly the quiz's current questions). The quiz and assessment editors use it for drag-and-drop; it replaces the old single-step `PATCH /api/quizzes/questions/:id/move`, which has been removed.
- `GET /api/enrollments/admin` accepts `userId` and returns `grantedBy`; `GET /api/reviews/admin` returns per-status `summary.counts`.
- Full detail: `phases/phase-6b-admin-states.md`.

## Phase 10 checklist (production hardening)
- Production Node version must be >= 22.12 (archiver is ESM-only).
- Server-side page guards (see Known issues).

## Known issues (tracked, not fixed)
- **Financial records still cascade on user delete.** `Transaction.course`, `Enrollment.course` and `Certificate.course` are now `onDelete: Restrict` (see Course archive & delete), so a course can no longer wipe payment records. `Transaction.user` is still `Cascade`: deleting a user permanently deletes their transactions, including paid ones. Before go-live consider `onDelete: Restrict` or soft-deleting users.
- **Currency display is USD-only.** `PAYMENT_CURRENCY` controls what Stripe charges, but `formatPrice()` on the frontend is hard-coded to USD. Changing the currency needs a matching frontend change.
- **Course price columns are floats.** `Course.price` and `Course.compareAtPrice` are `Float`, unlike the Phase 9 `Transaction` money columns (`Decimal(10,2)`). Checkout converts with `Math.round(price * 100)` (currency-decimals aware) so float error cannot change the charge, and snapshots the result as Decimal. Converting the Course columns to `Decimal(10,2)` is deferred (it touches the admin course form, catalog filters/sort and every price read).
- **Archived course page returns 404 for enrolled learners' bookmarks.** `GET /api/courses/slug/:slug` only serves `PUBLISHED` courses, so `/courses/<slug>` is a 404 for everyone once a course is archived (or unpublished), including learners who are enrolled and still have full access via the learner dashboard and player. Consider a "no longer available" page, or serving the page to enrolled learners.
- **Server-side page guards are deferred to Phase 10.** Access to `/admin/*` and `/finance/*` pages is checked in the browser only (`RequireAuth`), because the session token lives in `localStorage` and so is invisible to the server; real server-side page guards (Next.js middleware) need httpOnly cookies. The data is safe regardless: every admin and finance API endpoint enforces its role (ADMIN, or FINANCE + ADMIN for `/api/finance`), so a non-staff visitor sees at most an empty page shell.
- **A revoked certificate can't be re-issued.** `Certificate` is unique per learner and course, so "Issue manually" returns 409 for a revoked one. Needs a "reissue" (or un-revoke) action and a design for it.
- **Admin dashboard has no failed-payments item**, by decision (see Phase 6).
