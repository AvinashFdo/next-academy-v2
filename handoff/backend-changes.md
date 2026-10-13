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

## Known issues (tracked, not fixed)
- **Financial records still cascade on user delete.** `Transaction.course`, `Enrollment.course` and `Certificate.course` are now `onDelete: Restrict` (see Course archive & delete), so a course can no longer wipe payment records. `Transaction.user` is still `Cascade`: deleting a user permanently deletes their transactions, including paid ones. Before go-live consider `onDelete: Restrict` or soft-deleting users.
- **Currency display is USD-only.** `PAYMENT_CURRENCY` controls what Stripe charges, but `formatPrice()` on the frontend is hard-coded to USD. Changing the currency needs a matching frontend change.
- **Course price columns are floats.** `Course.price` and `Course.compareAtPrice` are `Float`, unlike the Phase 9 `Transaction` money columns (`Decimal(10,2)`). Checkout converts with `Math.round(price * 100)` (currency-decimals aware) so float error cannot change the charge, and snapshots the result as Decimal. Converting the Course columns to `Decimal(10,2)` is deferred (it touches the admin course form, catalog filters/sort and every price read).
- **Payments needing manual review are only logged.** A webhook with an amount/currency/metadata mismatch is not enrolled and only produces a `needs manual review` log line, and a learner who pays twice (e.g. two tabs) keeps one enrolment with the second payment only logged as `DUPLICATE PURCHASE … needs a manual refund`. Surface both in the Phase 6 finance/transactions pages (e.g. a "needs review" status or flag) so they are not lost in server logs.
- **Archived course page returns 404 for enrolled learners' bookmarks.** `GET /api/courses/slug/:slug` only serves `PUBLISHED` courses, so `/courses/<slug>` is a 404 for everyone once a course is archived (or unpublished), including learners who are enrolled and still have full access via the learner dashboard and player. Consider a "no longer available" page, or serving the page to enrolled learners.
