# Phase 8 — Module Assessments

**Build after:** Phase 2 (modules exist), Phase 3 (curriculum + quiz builder), Phase 5 (lesson player + quiz). If phase 7 (new question types) is done, nothing here conflicts with it, because assessments are **MCQ only**.

**Mockups**
- Admin: `handoff/mockups/NEXT Admin Pages.dc.html`
  - **Curriculum** → the Assessment row at the bottom of each module card. Modules 01–03 have one ("Edit assessment"); Module 04 has none ("+ Add assessment").
  - **Assessment builder** (switcher, or click "Edit assessment").
- Learner: `handoff/mockups/NEXT Learner Pages.dc.html`
  - **Lesson player** → sidebar. The Assessment row is at the bottom of each module's lesson list. Use the Tweaks setting `assessmentState` (locked / unlocked / passed / failed) to see each state on Module 03. Module 04's header shows the gated state.
  - **Assessment** (switcher, or click the unlocked/failed Assessment row) → start screen → in progress → result. The "Mockup only · Fill to pass / Fill to fail" box in the navigator is a demo helper. **Do not build it.**

Follow "Rebuild, don't restyle" (handoff/README.md).

---

## 1. Concept & rules

| Rule | Detail |
|---|---|
| One per module | Optional. A module has 0 or 1 assessment. Admins add it in the curriculum builder. |
| Question type | **Multiple choice only** (single correct answer, 2–6 options). Recommended 15–25 questions; the default template has 20. |
| Unlock | It becomes available when **every lesson in the module is complete** (lesson completion already requires passing that lesson's quiz). |
| Gate | **Passing unlocks the next module.** Until then, every lesson in the next module is locked: not openable, and blocked server-side. |
| Fail | Score below the pass mark. The next module stays locked. **Unlimited retries** (no cooldown in v1). |
| Best score | The best attempt counts. Once passed, it stays passed, even if a later practice retry scores lower (retries after passing are optional; see §4). |
| Answers | Correct answers are **never revealed** to the learner, before or after. The result shows a score **by lesson** instead. |
| Last module | An assessment on the final module gates **course completion / the certificate**, not a next module. |
| Naming | The sidebar row and the builder row say **"Assessment"**. The learner start screen heading says **"Module Assessment"**. |

Defaults: pass mark **80%** (lesson quizzes default to 70%), time limit **30 min**, auto-submit at 0:00.

## 2. Schema (`backend/prisma/schema.prisma`)

Reuse the existing `Quiz` / `Question` / `Option` / `QuizAttempt` tables, so builder and grading code is shared. A quiz now belongs to **either** a lesson **or** a module.

```prisma
enum QuizKind {
  LESSON_QUIZ
  MODULE_ASSESSMENT
}

model Quiz {
  id               String   @id @default(cuid())
  kind             QuizKind @default(LESSON_QUIZ)
  lessonId         String?  @unique          // was required — now null for assessments
  moduleId         String?  @unique          // NEW — set only for MODULE_ASSESSMENT
  passMark         Int      @default(70)     // service sets 80 when creating an assessment
  timeLimitMinutes Int?
  // … existing fields
  lesson Lesson? @relation(fields: [lessonId], references: [id], onDelete: Cascade)
  module Module? @relation(fields: [moduleId], references: [id], onDelete: Cascade)
}

model Module {
  // … existing
  assessment Quiz?
}

model Question {
  // … existing
  topicLessonId String?   // NEW — assessment only: which lesson the question covers (score-by-lesson)
  topicLesson   Lesson?   @relation("QuestionTopic", fields: [topicLessonId], references: [id], onDelete: SetNull)
}

model QuizAttempt {
  // … existing (userId, quizId, score, passed, answers, startedAt, completedAt …)
  attemptNumber  Int      @default(1)   // NEW
  expiresAt      DateTime?              // NEW — startedAt + timeLimit (server-enforced)
  questionOrder  Json?                  // NEW — [{ questionId, optionIds[] }] shuffled per attempt
  topicScores    Json?                  // NEW — [{ lessonId, correct, total }] (assessments)
  @@index([userId, quizId, passed])
}

model ModuleProgress {                  // NEW — cached gate state per learner per module
  id              String    @id @default(cuid())
  enrollmentId    String
  moduleId        String
  lessonsDoneAt   DateTime?             // all lessons complete
  assessmentPassedAt DateTime?
  bestScore       Int?
  attempts        Int       @default(0)
  enrollment Enrollment @relation(fields: [enrollmentId], references: [id], onDelete: Cascade)
  module     Module     @relation(fields: [moduleId], references: [id], onDelete: Cascade)
  @@unique([enrollmentId, moduleId])
  @@map("module_progress")
}
```

**Migration**
1. Add `QuizKind` and the new columns (all nullable or defaulted), then make `lessonId` nullable.
2. Backfill `kind = LESSON_QUIZ` for existing rows (handled by the default).
3. Add a raw-SQL check constraint, so a quiz has exactly one owner:
   ```sql
   ALTER TABLE "quizzes" ADD CONSTRAINT quiz_owner_xor
   CHECK ((kind = 'LESSON_QUIZ' AND "lessonId" IS NOT NULL AND "moduleId" IS NULL)
       OR (kind = 'MODULE_ASSESSMENT' AND "moduleId" IS NOT NULL AND "lessonId" IS NULL));
   ```
4. Create the `module_progress` table. Backfill rows for existing enrollments from `LessonProgress` (`lessonsDoneAt`).
5. Update every place that reads `quiz.lessonId` as non-null (TypeScript will flag them).

## 3. Backend

### Admin endpoints (ADMIN)
- `POST /api/modules/:moduleId/assessment` creates it (kind `MODULE_ASSESSMENT`, passMark 80, timeLimit 30, title `"Module NN assessment"`). Returns 409 if the module already has one.
- `GET /api/modules/:moduleId/assessment` returns it with its questions and options (including `isCorrect`) and `topicLessonId`.
- `PATCH /api/assessments/:id` updates `{ title, passMark (50–100), timeLimitMinutes (5–180 | null) }`.
- `DELETE /api/assessments/:id` (confirm in the UI). Deleting **removes the gate**: every learner can move on.
- Questions: reuse the quiz question endpoints with a `kind` guard. **Reject any type other than MCQ** (400 "Assessments support multiple choice only"). `topicLessonId` must be a lesson in the same module.
- Curriculum payload (`GET /api/courses/:id/curriculum`): each module includes `assessment: { id, questionCount, passMark, timeLimitMinutes } | null`.

### Learner endpoints (LEARNER, enrolled)
- `GET /api/courses/:courseId/progress` adds, per module:
  `assessment: null | { id, state: 'locked'|'unlocked'|'passed'|'failed', bestScore, attempts, questionCount, passMark, timeLimitMinutes }`
  and `gated: boolean` (true when the previous module's assessment isn't passed).
- `GET /api/assessments/:id/intro` returns the start-screen data: module title, covered lessons with durations, counts, pass mark, time limit, the next module's title, the last attempt score, and the attempt number.
- `POST /api/assessments/:id/attempts` starts an attempt.
  - **403** if the state is `locked`.
  - If an unexpired attempt is open, return it (resume) instead of creating a new one.
  - Shuffles question **and** option order and saves it to `questionOrder`.
  - Sets `expiresAt`.
  - Returns questions **without** `isCorrect`.
- `PATCH /api/attempts/:attemptId/answers` autosaves `{ questionId, optionId }`. Rejected after `expiresAt`.
- `POST /api/attempts/:attemptId/submit` grades on the server (below). It is also triggered by a scheduled sweep for expired attempts (cron/queue every minute, or lazily on the next request).

### Grading (`services/assessment.service.ts`)
```ts
const correct = questions.filter(q => answers[q.id] === q.options.find(o => o.isCorrect)!.id).length;
const score   = Math.round(correct / questions.length * 100);   // unanswered = wrong
const passed  = score >= quiz.passMark;
const topicScores = groupBy(questions, q => q.topicLessonId).map(([lessonId, qs]) => ({
  lessonId, total: qs.length, correct: qs.filter(q => answers[q.id] === correctOptionId(q)).length }));
```
Then, in **one transaction**:
1. Update the attempt (`score`, `passed`, `completedAt`, `topicScores`, `attemptNumber`).
2. Upsert `ModuleProgress`: `attempts++`, `bestScore = max(...)`, and if passed `assessmentPassedAt = now()` (only if it was null).
3. If passed and this is the **last** module, run the existing course-completion and certificate logic.
4. Return `{ score, passed, correct, total, passMark, topicScores (with lesson titles), nextModule: { id, title, firstLessonId, lessonCount, minutes } | null, attemptNumber }`. **No per-question correctness.**

### Gate enforcement (server-side; the UI lock alone isn't enough)
Add `assertModuleUnlocked(userId, lessonId)` to:
- `GET /api/lessons/:id` (learner content)
- progress/complete endpoints
- lesson quiz attempt start

A lesson is accessible only when: the previous module has no assessment, **or** its `ModuleProgress.assessmentPassedAt` is set, **and** the existing sequential-lesson rule passes. Return 403 `{ code: 'MODULE_GATED', moduleId }` so the frontend can show the gated message.

Recompute `ModuleProgress.lessonsDoneAt` whenever a lesson completes. When the last lesson of a module completes, the assessment becomes `unlocked`, so send the progress update with `assessmentUnlocked: true` (the player can toast "Module 03 assessment unlocked").

### Admin edits to live courses
- Adding an assessment to a module learners have already finished: learners who have already started the next module **keep access** (grandfathered: set `assessmentPassedAt` to a sentinel or add `waivedAt`). Learners who haven't started it yet are gated. Show a one-line warning in the builder when the course has enrollments.
- Changing the pass mark doesn't re-grade past attempts.

## 4. Admin UI

### 4a. Curriculum builder — Assessment row (`admin/courses/[courseId]/builder`)
At the bottom of every module card, under "+ Add lesson":
- **Has an assessment:** dark row (`#161B26`, 14px radius, inset 12px from the card edges).
  - Yellow `#FFD98A` 34px tile with "A" (or the Lucide `ClipboardCheck` icon).
  - Title **"Assessment"** with a meta line (`#B9C3D6`): "20 questions · Pass 80% · 30 min · Required to unlock Module 04" (on the last module: "…unlock the certificate").
  - White **"Edit assessment"** button.
- **No assessment:** dashed `#BFCDE0` row on `#FAFBFD`, a grey tile, "Assessment" in muted text, the helper "None — learners go straight to the next module", and an outline **"+ Add assessment"** button. Clicking it creates the assessment and opens the builder.
- The module header meta adds "· Assessment" when one exists.
- The assessment row is **not draggable**; it always sits at the bottom of its module.

### 4b. Assessment builder (`admin/courses/[courseId]/modules/[moduleId]/assessment`)
Same structure as the quiz builder, with these differences:
- **Header:** "‹ Back to curriculum"; a dark pill **ASSESSMENT** (yellow text) + "MODULE 03" eyebrow; the H1 is the module title; sub "Course · Multiple choice only · N questions". Actions: Delete assessment (red text, confirm dialog), Preview as learner ↗, **Save assessment** (primary).
- **Settings card:** Assessment title; Pass mark % (helper "= 16 of 20 correct", updates live); Time limit min (helper "Auto-submits at zero").
- **Unlock rule card** (dark `#161B26`, decorative blue circle, read-only): opens when all N lessons are complete → must pass to unlock {next module / certificate} → unlimited retries, answers not revealed.
- **Question list:** "Questions (N)" + "Recommended 15–25". Scrollable (max 600px). Each row shows number · text · the covered lesson in caps. Selected row = tint + accent left edge. "+ Add question" at the bottom. Drag to reorder (order is the admin default; learners get a shuffled order).
- **Editor card** (yellow 4px top accent, `inset 0 4px 0 #FFD98A`):
  - "Question N" + a static "Multiple choice only" chip (**no type switcher**).
  - Question textarea.
  - Options: click a circle to mark the one correct answer (same green state as quizzes). 2–6 options, "+ Add option".
  - **"Lesson this question covers"** select, limited to the module's lessons, with the helper "Used to show learners their score by lesson".
  - Delete / Duplicate.
- **Validation before save:** ≥ 5 questions; every question has text, ≥ 2 options, exactly 1 correct, and a covered lesson. Show inline errors and disable Save until fixed.

## 5. Learner UI

### 5a. Lesson player sidebar — Assessment row (`learner/courses/[courseId]/learn`)
Place it after the last lesson of each module that has an assessment (inside the expanded module): a card-style row, 14px radius, margin `8px 14px 4px`, 28px icon tile, title **"Assessment"**, and a sub line.

| State | When | Style | Sub line | Right tag | Click |
|---|---|---|---|---|---|
| **Locked** | Not all lessons done | `#F7F9FC` bg, dashed `#DDE5F0` border, 70% opacity, grey **lock** icon (Lucide `Lock`) | "Complete all lessons to unlock" | — | none (`not-allowed`) |
| **Unlocked** | All lessons done, no attempt yet | `#EAF2FC` bg, 1.5px accent border, accent tile with ▶ (white), accent title | "20 questions · 30 min · Pass 80%" | accent pill **Start** | → start screen |
| **Passed** | Best score ≥ pass mark | white bg, mint border, mint tile with green ✓ | "Passed · 90%" in green | — | none (optionally opens the last result) |
| **Failed** | Attempted, never passed | `#FDF3F3` bg, `#F2C9C9` border, red-tint tile with red ✕ | "Not passed · 65%" in red | red pill **↻ Retry** | → start screen (retry variant) |

**Gated next module:** the module header meta becomes "Locked · Pass the Module 03 assessment" in amber `#8A5A00`, bold. All its lessons render in the locked style. The sidebar's "X of Y lessons completed" counts lessons only.

### 5b. Start screen (`learner/courses/[courseId]/assessment/[assessmentId]`)
It has a stronger, darker look than the light lesson-quiz start, to signal that it matters more:
- **Dark hero card:** `#161B26`, 32px radius, 14px padding, a large blue circle at 28% opacity in the top-right.
  - **Left:**
    - yellow pill "MODULE 03 · FINAL CHECK" (+ "ATTEMPT 2" translucent pill on retry);
    - H1 **"Module Assessment"** (800, clamp 38–56px);
    - the module title in `#BFD7F7`;
    - a one-line explanation;
    - **COVERS:** the module's lessons with green ✓ circles and durations.
  - **Right:** the module image filling a 22px-radius panel, with a white floating card at the bottom: amber lock tile + "PASS TO UNLOCK" / "Module 04 · {title}" (on the last module: "Course certificate").
- **3 white stat cards:** Questions (20, "Multiple choice") · Time limit (30 min, "Starts when you begin") · Pass mark (80%, "16 of 20 correct").
- **Warning banner** (`#FFF4DF`, 1.5px `#F5D9A0` border): yellow "!" tile, **"You must pass to unlock the next module"**, and "Module 04 stays locked until you score 80% or more. You can retry as many times as you need — only your best score counts."
- **Retry only:** a "Your last attempt" card. It has the score pill and a bar with a black pass-mark marker labelled "Pass 80%", plus "You need N more correct answers to pass…".
- **Footer card:** "Before you begin" with 3 numbered tips (timer keeps running and auto-submits; new order on each attempt; score by lesson afterwards). Buttons: **Start assessment / Retry assessment** (dark `#161B26`) + outline "Review module lessons" (→ the module's first lesson).

### 5c. In progress
It uses the lesson quiz layout with a different treatment:
- **Header card:** dark `#161B26` (not white) with a small blue circle. Eyebrow "MODULE ASSESSMENT · MODULE 03" in **yellow `#FFD98A`**, the module title (white, 24px), "Question N of 20 · X answered", and a progress bar (white 14% track, **yellow** fill). The timer pill is translucent white on dark and turns red under 2 minutes.
- **Question card:** white with a **4px yellow top accent** (`box-shadow: inset 0 4px 0 #FFD98A`). The top line shows "Question N · Multiple choice" and "Covers: {lesson}". The options are identical to the quiz MCQ options (accent selected state).
- **Navigator:** 5-column grid of 20. Current = ink; **answered = `#FFE7B0`** (yellow, not the quiz's blue); unanswered = outlined. Legend; "Pass mark is 80%. Passing unlocks Module 04."; "Submit assessment" outline button.
- Prev / Next / **Submit assessment** (dark). On submit with unanswered questions, show a confirm dialog: "You have N unanswered questions. They'll be marked wrong."
- Autosave each answer. Refreshing resumes the same attempt with the remaining time. Leaving the page shows a native "leave site?" prompt.

### 5d. Result
- **Hero:** mint `#DDF1E6` (pass) or `#FDECEC` (fail).
  - Score ring (conic, green/red) with a **black tick at the pass-mark angle** on the ring.
  - Pills: "✓ PASSED · MODULE 03 COMPLETE" or "NOT PASSED", plus a dark "MODULE ASSESSMENT" pill.
  - H1: pass "Congratulations — you passed!"; fail "Not quite — you can do this".
  - Explanation: pass "Module 04 is now unlocked…"; fail "You scored 65%. The pass mark is 80% — that's 3 more correct answers. Module 04 stays locked until you pass."
  - Chips: X of 20 correct · Pass mark · Time taken · Attempt N.
- **Pass:** an **"Unlocked next module" card**. Module image, green "UNLOCKED" pill, "MODULE 04", title, "3 lessons · 48 min · Up next: {first lesson}". Buttons: **Continue to Module 04 →** (primary, opens the first lesson) and "Back to dashboard". On the last module, show the certificate card instead (→ My certificates).
- **Fail:** buttons in the hero: **↻ Retry assessment** (dark → the start screen in retry mode) and "Back to course".
- **Score by lesson card.**
  - On pass: white, titled "How you did by lesson".
  - On fail: amber `#FFF8EA`, titled **"Review the lessons before retrying"**, with copy explaining that correct answers aren't shown.
  - One row per covered lesson: "LESSON n" + title, a bar (green ≥ pass mark, amber below) and %. Below the pass mark: an outline **"Review lesson"** button (→ that lesson in the player). Otherwise: a "✓ Strong" pill.
  - Fail also shows a footer line with a lock icon: "Module 04 · … stays locked until you pass."
- **No per-question answer review** for assessments, unlike lesson quizzes.

### Dashboard touch-points (small)
- The "Pick up where you left off" card: if the next step is an unlocked or failed assessment, show "Module 03 assessment · Ready to start / Retry" with a **Start assessment** CTA instead of a lesson.
- Course card meta, when gated: "Pass the Module 03 assessment to continue".

## 6. Acceptance checklist
- [ ] Admin can add, edit and delete an assessment per module. The row shows the correct state in the curriculum builder.
- [ ] The builder rejects non-MCQ questions, and Save is blocked until validation passes.
- [ ] Learner: the Assessment row is **locked** until the module's lessons are complete, then **unlocked**.
- [ ] Opening any lesson in the next module before passing returns **403 MODULE_GATED** (test by calling the API directly) and the UI shows it locked.
- [ ] Failing shows the score, how many more correct answers are needed, the score by lesson with Review lesson buttons, and Retry. The next module stays locked.
- [ ] Passing unlocks the next module immediately. "Continue to Module 04" opens its first lesson.
- [ ] Timer: refreshing resumes the attempt; it auto-submits at zero on the server even if the tab is closed.
- [ ] The learner API never returns `isCorrect` or per-question correctness for assessments.
- [ ] An assessment on the last module gates the certificate.
- [ ] Existing lesson quizzes still work (with `kind = LESSON_QUIZ`).
