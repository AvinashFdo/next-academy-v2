# Phase 5 — Learner area

**Mockup:** `NEXT Learner Pages.dc.html` (switcher: Sign in, Dashboard, Lesson player, Quiz, Certificates, Profile). Tweak `googleUser` shows the Google-account variant of Profile.

## Auth (`app/(auth)/*`, layout + 4 forms)
Split layout: left white column (logo, centred 420px form, small footer) · right framed photo panel (`tint-strong` frame, dark gradient, big testimonial quote, avatar, "★ 4.8/5 from 2,400+ learners" card). Right panel hides below ~900px.
- **Sign in**: "Welcome back", Continue with Google, divider, email, password, Remember me, Forgot password?, primary Sign in, "Create an account" link.
- **Register**: Google, name, email, password with 4-segment strength meter + hint, terms checkbox, Create account.
- **Forgot**: back link, email, Send reset link → success state (mint card "Check your inbox", Resend email). The mockup's "Open reset link (demo)" button is mockup-only.
- **Reset**: new + confirm password, live requirements checklist, Update password.
Keep all existing auth logic, validation and Google OAuth.

## Dashboard (`learner/dashboard/page.tsx`)
Uses the public header (logged-in state), not the old `LearnerNav`.
- Hero band (white → tint): date, "Welcome back, {first name}" (name in accent), overall-progress pill.
- "Pick up where you left off" card from `resume` (image with play button, title, "Lesson X of Y · lesson title", progress, minutes left, Resume lesson / Course overview) + 2×2 pastel stat cards (Enrolled, Completed, Quiz pass rate, Certificates).
- **My courses** with segmented tabs In progress / Completed / All (counts). Light course cards with status pill, progress bar, "Lesson X of Y", button (Continue / Start course / View certificate).
- Right column: Recent quiz results list (score coloured, Pass/Fail pill) + butter "Certificates" link card.
- "Recommended for you" angled tint section with 3 compact course cards.
- Empty state (no enrollments): friendly card + Browse courses.

## Lesson player (`learner/courses/[courseId]/learn/page.tsx`)
- Focus top bar (white): logo · "‹ My dashboard" · centred course title + progress bar + % · avatar. (Restyle `LearnerNav` into this.)
- Main: rounded video area (existing embed/video logic), lesson eyebrow "MODULE 03 · LESSON 8", title, meta chips (duration, Video, N resources, Quiz), Previous / Next buttons.
- **Tabs** replace the accordion: Overview (description + key takeaways) · Resources (N) (file-type tile, name, size, Download) · Interactive (existing InteractivePlayer) · Quiz (tinted card: questions, pass mark, time limit, status pill, Start/Retake quiz). Only show tabs that have content.
- Completion bar under content: amber note "Pass the quiz to complete this lesson…" when blocked + Mark as complete button (disabled state styled).
- Right sticky sidebar: "Course content", "X of Y lessons completed", progress, **modules accordion** (MODULE nn, title, "done/total · minutes"), lesson rows with status circle (✓ done green, ▶ active accent, ○ open, locked dimmed), left accent edge on active, durations.
- Opening a lesson calls the new `/view` endpoint (for resume).

## Quiz (`learner/courses/[courseId]/quiz/[lessonId]/page.tsx`)
- **Start / retake screen (shown before the timer starts)** — two columns. Left: framed lesson image (light-blue frame for first attempt, butter frame for retake) with a white "LESSON 08 · title" chip top-left and "Pass this check-in to unlock “{next lesson}”" over a dark gradient at the bottom. Right: status pill (first: "QUIZ · MODULE nn · LESSON n" blue; retake: "ATTEMPT n · QUIZ" amber), H1 (first: quiz title; retake: "Ready for another go?"), one-line explanation, 3 pastel stat tiles (Questions + type split, Time limit, Pass mark + "X of N correct"). Retake only: "Your last attempt" card with score pill and a bar showing last score against a black pass-mark marker, plus "You need N more correct answers to pass". "Before you begin" numbered tips (different copy for first vs retake). Buttons: primary Start quiz / Retake quiz (starts the timer) + outline "Review the lesson first". The results page "Retake quiz" returns here, not straight into questions.
- Header card: eyebrow, quiz title, "Question N of M · X answered" progress, timer pill (existing time-limit logic; turns danger colour under 1 min).
- Question card: type label, large question, lettered option buttons (selected = accent border + tint), short answer textarea; Previous / Next / Submit.
- Right navigator: numbered grid (current ink, answered tint, unanswered outlined), legend, pass-mark note, Submit quiz.
- **Results**: mint (pass) / red-tint (fail) hero with score ring (conic gradient), PASSED/NOT PASSED pill, title, explanation, chips (X of M correct, time taken, attempt N), buttons (Continue to next lesson — only when passed, Retake quiz, Back to lesson). "Review your answers" list with correct/incorrect markers, your answer, correct answer when wrong.

## Certificates (`learner/certificates/page.tsx` — currently a placeholder)
- Tinted angled hero: "My certificates", subtitle, Earned / In progress counters.
- Grid of certificate cards: pastel frame containing an HTML certificate preview (logo, number, "CERTIFICATE OF COMPLETION", learner name, course, issued date, seal) → Download PDF, Add to LinkedIn (LinkedIn add-to-profile URL with cert number + verify link), Copy link (public verify URL).
- "On your way" list of in-progress courses with progress + "N lessons to go" + Continue.
- Empty state when none earned.

## Profile & settings (`learner/profile/page.tsx` — currently a placeholder)
- Hero with large rounded avatar, name, email · "Learner since {month year}".
- Left nav: Profile details · Password & security · Notifications · Purchase history (deep-linkable via `?tab=`).
- Profile details: photo change/remove, full name, email (read-only + info note for Google users), Cancel / Save changes.
- Password & security: change password form (LOCAL users only; Google users see a note instead), Connected accounts row (Google connected/connect).
- Notifications: 4 toggles bound to the new user fields.
- Purchase history: table (date, course, amount via `formatPrice`, status pill, Receipt link).

## Delete / replace
- Dark navy dashboard header band and dark course cards
- Accordion sections in the lesson player
- `learner/profile` and `learner/certificates` placeholder components

## Acceptance checklist
- [ ] Resume card opens the exact last lesson
- [ ] Player sidebar groups by module and respects locks
- [ ] Quiz pass/fail both render correctly; passing unlocks the next lesson
- [ ] Certificates download a real PDF; verify link works logged-out
- [ ] Google user: email locked, no password form
- [ ] All pages usable at 390px
