# NEXT Academy v2 - Security Audit Log

## Purpose
This document tracks all security audit findings, fixes applied,
and outstanding issues. Updated after each audit round.

## Audit Rounds
- [x] Round 1: Secrets, Data Exposure, API Response Leakage
- [ ] Round 2: User Data Isolation and Authorization
- [ ] Round 3: File Upload Security
- [ ] Round 4: Pre-Stripe Payment Security

## Round 1 - Secrets, Data Exposure, API Response Leakage
**Status:** Complete
**Date:** 2026-09-23

### Findings

### F1 - Quiz attempts trust a client-supplied courseId with no enrollment or ownership check
**Status:** Fixed
**Severity:** High
**Location:** backend/src/services/quiz.service.ts:299-316 (`startQuizAttempt`), backend/src/controllers/quiz.controller.ts:237-263 (`startAttempt`)
**Description:** `POST /api/quizzes/:quizId/start` reads `courseId` straight from `req.body` and passes it into `prisma.quizAttempt.create()` without ever checking that (a) the learner is enrolled in that course, or (b) that `courseId` actually matches the course that owns the quiz's lesson. `submitQuizAttempt` later only checks `attempt.userId !== userId`, never re-validates the courseId/enrollment relationship either.
**Risk:** A learner can start (and pass) a quiz while supplying an arbitrary `courseId` in the request body, for a course they are not enrolled in. Since `getMyAttempts`, `getLearnerDashboardStats`, and the quiz-pass-rate/certificate-eligibility logic all filter `QuizAttempt` by `{ userId, courseId }`, this lets a learner inject fabricated "passed" attempts into any course's stats without ever enrolling, polluting progress/completion data and potentially unlocking lesson completion (`markLessonComplete` checks for a `passedAttempt` on the quiz's own id, so this is currently a data-integrity/stats-pollution issue rather than a lesson-unlock bypass, but it directly undermines the accuracy of dashboard/certificate data once certificates go live).
**Recommended fix:** In `startQuizAttempt`, look up the quiz's lesson to get the authoritative `courseId` (ignore the client-supplied value entirely), and verify an active enrollment exists for `(userId, courseId)` before creating the attempt. Apply the same derived-courseId check in `submitQuizAttempt`.
**Fix applied:** `startQuizAttempt` (backend/src/services/quiz.service.ts) now fetches the quiz with its `lesson.courseId`, throws 403 if the claimed `courseId` doesn't match, and throws 403 if no `Enrollment` row exists for `(userId, courseId)`, all before creating the attempt. `submitQuizAttempt` was left unchanged — only the exact fix requested for `startQuizAttempt` was applied; re-validating courseId/enrollment on submit as well remains a follow-up if wanted.

### F2 - CSP override for `/uploads/interactive` strips all directives except `frame-ancestors`, and interactive HTML runs on the same origin as the API
**Status:** Fixed (superseded by the F5 fix)
**Severity:** Medium
**Location:** backend/src/server.ts:44-53
**Description:** The middleware added to permit the frontend to iframe self-contained interactive HTML files calls `res.setHeader('Content-Security-Policy', 'frame-ancestors ...')`, which *replaces* helmet's entire CSP for that path rather than adding to it — so `script-src`, `object-src`, `default-src`, etc. are all unset for anything under `/uploads/interactive/*`. In addition, these admin-uploaded HTML files are served from the same origin as the API (`http://localhost:5000`), not a sandboxed/separate origin.
**Risk:** Currently these files can only be uploaded by ADMIN accounts, so the immediate risk is limited to a compromised or malicious admin account. If that trust boundary ever changes (e.g. instructors or any non-super-admin role gets upload rights), an uploaded HTML file has effectively unrestricted script execution on the API's own origin, including the ability to `fetch()` same-origin API routes. It also isn't a real "leak" of data — this is a hardening gap, not an active exploit today — but is exactly the kind of thing that becomes a critical stored-XSS vector the moment upload permissions widen.
**Recommended fix:** Consider serving `/uploads/interactive` from a separate origin/subdomain (a common pattern is `usercontent.<domain>`) with `sandbox` on the iframe already limiting script capability somewhat (the frontend's `InteractivePlayer` does set `sandbox="allow-scripts allow-same-origin allow-forms allow-popups"` — note `allow-scripts` + `allow-same-origin` together effectively neutralizes the sandbox for same-origin content, which is a related but separate weakness worth revisiting together with this one). At minimum, keep restricting uploads to ADMIN only and document that assumption clearly since the CSP relaxation depends on it.
**Fix applied:** The plain-static-file route this finding was about no longer exists (see F5) — `/uploads/interactive` is no longer served by `express.static` at all, so the blanket middleware CSP override is gone. The replacement `serveInteractive` handler (backend/src/controllers/lesson.controller.ts) now reads helmet's existing `Content-Security-Policy` value off the response, strips any prior `frame-ancestors` directive, and appends a fresh `frame-ancestors 'self' <FRONTEND_URL>` — so `script-src`/`object-src`/etc. from helmet's defaults are preserved instead of being wiped out. The frontend's `sandbox` attribute (see F5) also no longer includes `allow-same-origin`, closing the other half of this finding. **Deviation from the literal instructions:** the fix spec also asked for `res.setHeader('X-Frame-Options', 'ALLOW-FROM ' + frontendUrl)`. This was deliberately *not* added — `ALLOW-FROM` was removed from every current browser years ago, and modern Chrome/Firefox/Edge deny framing outright when they see an X-Frame-Options value they don't recognize, which would have broken the iframe instead of permitting it. `X-Frame-Options` is removed entirely for this response instead, leaving CSP `frame-ancestors` (which every current browser honors and which takes precedence over XFO when both are present) as the sole framing control — the same approach already used successfully elsewhere in this codebase.

### F3 - JWTs are stored in `localStorage`, not an httpOnly cookie
**Status:** Deferred — deliberate architectural decision, revisit in Phase 10 production hardening
**Severity:** Medium
**Location:** frontend/src/lib/auth.ts:12-31, frontend/src/lib/api.ts:12-18
**Description:** `setAuth`/`getToken` persist the JWT in `localStorage` (`na_token`), and the axios interceptor reads it from there on every request. This is a widely-used pattern in this codebase (including the deliberate query-string token workaround for the H5P/interactive iframe), but it means any successful XSS anywhere in the app has direct access to the auth token, with no httpOnly protection.
**Risk:** A single XSS bug (stored or reflected) anywhere on the frontend, or in any third-party script/library included on the page, can silently exfiltrate the token and fully impersonate the user (session hijack), not just deface the page.
**Recommended fix:** No action requested for this round; flagging as an architectural trade-off worth a deliberate decision (httpOnly cookie + CSRF token vs. current approach) rather than a quick fix, since it touches the token-in-query-string pattern already relied on elsewhere.

### F4 - Unexpected (non-operational) errors return `error.message` to the client whenever `NODE_ENV !== 'production'`
**Status:** Deferred — ensure `NODE_ENV=production` is set at deploy time
**Severity:** Low
**Location:** backend/src/server.ts:90-102
**Description:** The global error handler only masks error details when `process.env.NODE_ENV === 'production'`. Any non-`AppError` thrown (raw Prisma errors, unexpected `TypeError`s, etc.) returns its `.message` to the client otherwise. This is a normal and intentional dev-mode convenience, not a bug in itself.
**Risk:** If `NODE_ENV` is ever left unset or misconfigured to something other than exactly `'production'` in a real deployment, internal error messages (e.g. Prisma constraint/column names, internal object shapes) would leak to API clients. This is a configuration-dependent risk, not a code defect.
**Recommended fix:** No code change requested for this round; recommend confirming the production deployment's environment variables explicitly set `NODE_ENV=production`, and optionally treat any non-production value as "unsafe by default" (invert the check to `NODE_ENV === 'development'`) so a missing env var fails closed instead of open.

### F5 - Interactive lesson content is served as unauthenticated static files with no enrollment check
**Status:** Fixed
**Severity:** Low
**Location:** backend/src/server.ts:38-53, backend/src/services/lesson.service.ts (`uploadInteractive`)
**Description:** Unlike `LessonResource` downloads (which go through `downloadResource` and explicitly check enrollment via `getResourceForDownload`), files under `/uploads/interactive/*` are served by plain `express.static` with no auth at all. The only thing standing between an unauthenticated user and the file is knowing (or guessing) its randomized filename.
**Risk:** Low in practice (filenames use `Date.now()-random.ext`, and the URL is only ever handed to already-enrolled learners via the enrollment-gated `getCourseLearningData` response), but it is an inconsistency with the resource-download pattern: if a learner shares a direct interactive-content link, or a filename is otherwise discovered, anyone can load that lesson's interactive content without ever enrolling.
**Recommended fix:** No action requested for this round; noting the inconsistency with `downloadResource`'s enrollment gate for future consideration if stricter content gating is desired.
**Fix applied:** Removed the `express.static` mount for `/uploads/interactive` entirely (backend/src/server.ts) — the folder is no longer reachable by URL guessing at all. Added `GET /api/lessons/:lessonId/interactive/serve` (backend/src/routes/lesson.routes.ts, backend/src/controllers/lesson.controller.ts) which looks up the lesson's `interactiveUrl` server-side, and — mirroring `getResourceForDownload`'s pattern exactly — lets ADMIN through unconditionally and requires an active `Enrollment` row for `(userId, courseId)` for everyone else, returning 403 otherwise. Since the file is loaded as an `<iframe src>` (which can't carry an `Authorization` header), the route skips the `authenticate` middleware and verifies the JWT itself from either the header or a `?token=` query param — the same pattern already used and load-bearing elsewhere in this app. The frontend (`InteractivePlayer.tsx`) now builds its `src` from this authenticated endpoint (`/api/lessons/:lessonId/interactive/serve?token=...`) instead of a static URL, and its `sandbox` attribute had `allow-same-origin` removed (now `allow-scripts allow-forms allow-popups`) so the iframe can no longer reach the parent page's cookies/localStorage/DOM even though it's same-origin.

### F6 - `crossOriginResourcePolicy: 'cross-origin'` helmet override is broader than the default
**Status:** Accepted — necessary for the split frontend/backend deployment
**Severity:** Low (informational)
**Location:** backend/src/server.ts:28-32
**Description:** Helmet's default `Cross-Origin-Resource-Policy` is `same-origin`; this app explicitly overrides it to `cross-origin` globally (for all responses, not just static assets) so the frontend origin can load thumbnails/interactive content/API responses cross-origin.
**Risk:** This is a deliberate, reasonable choice for a split frontend/backend deployment and is not a vulnerability by itself, but it does remove a defense-in-depth layer that would otherwise limit which sites can load raw bytes from this origin (e.g. via `<img>`/`<script>` inclusion from an unrelated third-party site). Combined with CORS already being properly restricted to `FRONTEND_URL`, actual risk is minimal.
**Recommended fix:** No action requested; informational only.

### No findings (checked, clean)
The following were specifically audited per the task's checklist and found to be handled correctly:
- No hardcoded secrets, API keys, JWT secrets, DB connection strings, or Stripe keys found anywhere in source (`backend/src`, `frontend/src`). `JWT_SECRET`, email credentials, and `GOOGLE_CLIENT_ID` audience are all read from `process.env` with no fallback literal values (backend/src/utils/jwt.ts, backend/src/utils/email.ts, backend/src/services/auth.service.ts).
- No `.env`, `.env.local`, or similar files are tracked by git or present in git history (`git ls-files` / `git log --all --full-history` both empty). `.env.example` (backend) contains only blank keys, no real values. `.gitignore` at root, backend, and frontend all correctly exclude `.env*`.
- All `process.env.*` usage in `frontend/src` is `NEXT_PUBLIC_*`-prefixed; no server-only secret is referenced from client code.
- Auth responses (`register`, `login`, `googleLogin`, `getMe`) never return `password`, `passwordResetToken`, `passwordResetExpires`, or `googleId` — every user-facing query is either explicitly `select`-scoped or manually re-mapped to a safe object before being returned (backend/src/services/auth.service.ts, user.service.ts).
- The public catalog endpoints (`getPublishedCourses`, `getCourseBySlug`) never expose lesson `videoUrl`, `embedCode`, `interactiveUrl`, or `resources` — lesson data is `select`-scoped to `id, title, description, order, quiz: {id, title}` only, pre-enrollment (backend/src/services/course.service.ts:85-105).
- `getQuizForLearner` explicitly excludes `Option.isCorrect` and `Question.expectedAnswer` via `select` (backend/src/services/quiz.service.ts:46-74); only the ADMIN-only `getQuizByLesson`/`/lesson/:lessonId/admin` route returns full answer data, correctly gated by `authorizeRoles('ADMIN')`.
- Every learner-facing enrollment/progress/quiz-attempt endpoint derives its `userId` from `req.user!.id` (the authenticated JWT), never from a client-supplied param — confirmed across `enrollment.controller.ts`, `progress.controller.ts`, and `quiz.controller.ts`. `submitQuizAttempt` additionally checks `attempt.userId !== userId` and throws 403.
- Every admin-only route across `course.routes.ts`, `lesson.routes.ts`, `quiz.routes.ts`, `user.routes.ts`, and `enrollment.routes.ts` (admin section) uses both `authenticate` **and** `authorizeRoles('ADMIN')` — no route was found with `authenticate` alone that should have been role-gated. The one route using `authenticate` alone by design, `GET /api/resources/:resourceId/download`, correctly branches on role and enrollment inside `getResourceForDownload` (ADMIN bypass, LEARNER requires an active enrollment row).
- No `console.log`/`console.error`/`console.warn` in backend or frontend source outputs request bodies, tokens, or user PII. Backend has exactly 3 console calls total (unexpected-error log, startup log, email-failure log), all server-side only and free of secrets. Frontend has exactly 1 (`app/error.tsx`'s error boundary, standard Next.js pattern).
- Prisma query logging (`log: ['query', 'error', 'warn']`) is enabled only when `NODE_ENV === 'development'`; production only logs `['error']`.
- CORS is restricted to a single configured origin (`process.env.FRONTEND_URL`, fallback `http://localhost:3000`) with `credentials: true` — not wildcarded.
- `certificate.routes.ts`, `payment.routes.ts`, and `finance.routes.ts` are unimplemented stubs (no routes registered yet), so there is nothing to audit there until those rounds/phases begin.
- No hardcoded credentials found in `README.md`, `frontend/README.md`, or `frontend/AGENTS.md` — the root `README.md` only documents env var *names*, not values.

### Fixes Applied

- **F1** - `startQuizAttempt` (backend/src/services/quiz.service.ts) now derives `courseId` ownership from the quiz's lesson and requires an active enrollment before creating a `QuizAttempt`. Both checks throw 403 on failure.
- **F2** - Superseded by the F5 rework: the CSP-overwriting static-file middleware is gone along with the static route it protected. The new `serveInteractive` handler additively appends `frame-ancestors` to helmet's existing CSP instead of replacing it. The broken `X-Frame-Options: ALLOW-FROM` suggested in the fix spec was intentionally omitted (see F2 notes above) since it would have caused Chrome/Firefox/Edge to block the iframe outright; `X-Frame-Options` is removed for this response instead, leaving CSP `frame-ancestors` as the sole (and correctly supported) framing control.
- **F5** - `/uploads/interactive` is no longer statically served at all. A new authenticated route, `GET /api/lessons/:lessonId/interactive/serve`, checks ADMIN-or-enrolled access before streaming the file, mirroring the existing `downloadResource` pattern. The frontend now loads interactive content through this endpoint with a query-string token (iframe `src` can't send headers), and the iframe's `sandbox` no longer includes `allow-same-origin`.

Verification: `npx tsc --noEmit` passes with 0 errors on both `frontend` and `backend`.

### Outstanding Issues

- F3 (Medium) - Deferred. JWT-in-localStorage architectural trade-off; revisit deliberately in Phase 10 production hardening.
- F4 (Low) - Deferred. Confirm `NODE_ENV=production` is set in every real deployment target so error-message masking is actually active.
- F6 (Low, informational) - Accepted. `crossOriginResourcePolicy: 'cross-origin'` is broader than helmet's default but necessary for the split-origin frontend/backend deployment.
- Not in scope for this pass, noted for awareness: `submitQuizAttempt` still doesn't re-validate the courseId/enrollment relationship (only `startQuizAttempt` was covered by the F1 fix spec); the F2/F5 rework only restricts *this app's* iframe sandboxing and CSP — it does not by itself prevent a malicious admin-uploaded HTML file from making authenticated same-origin `fetch()` calls to the API, since the file is still served from the API's own origin (a separate-origin/subdomain change would be needed to close that fully, as noted under F2).
