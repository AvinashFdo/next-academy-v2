# Phase 7 — New question types: True / False, Fill in the Blanks, Drag & Drop

**Build after Phase 5 (learner quiz) and Phase 3 (admin quiz builder)**, or fold into them if they aren't built yet.
**Mockups:**
- Admin: `handoff/mockups/NEXT Admin Pages.dc.html` → **Quiz builder**. Questions 2 (True/False), 4 (Fill in the blanks) and 6 (Drag & drop) are the new types. The type switch at the top of the editor changes the editor.
- Learner: `handoff/mockups/NEXT Learner Pages.dc.html` → **Quiz** → Start quiz → use the question navigator (2, 4, 6). Submit to see how each type shows in "Review your answers".

Follow "Rebuild, don't restyle". New types must reuse the existing quiz layout: header card, question card, navigator, results page.

---

## 1. Schema changes (`backend/prisma/schema.prisma`)

```prisma
enum QuestionType {
  MCQ
  SHORT_ANSWER
  TRUE_FALSE
  FILL_BLANK
  DRAG_DROP
}

model Question {
  // existing fields …
  type           QuestionType @default(MCQ)
  expectedAnswer String?      // SHORT_ANSWER only (unchanged)
  config         Json?        // per-type settings, see below
  points         Float        @default(1)
  // relations unchanged: options Option[]
}
```

No new tables. MCQ and short answer are unchanged. The new types store their settings in `config`, checked with a zod schema per type in the service:

| Type | `config` shape | Notes |
|---|---|---|
| `TRUE_FALSE` | `{ "correct": true }` | Two fixed choices, so it doesn't use `Option` rows. |
| `FILL_BLANK` | `{ "template": "Agree the [blank], not the method, and set [blank] points up front…", "blanks": [ { "answers": ["outcome", "result"] }, { "answers": ["check-in", "check in", "checkin"] } ], "caseSensitive": false, "partialCredit": false }` | `blanks.length` **must equal** the number of `[blank]` tokens in `template`. The first answer in each list is the one shown in the review. |
| `DRAG_DROP` | `{ "zones": [ { "id": "z1", "label": "Delegate it" }, … ], "items": [ { "id": "i1", "text": "Weekly status report", "zoneId": "z1" }, … ], "partialCredit": false }` | 2–4 zones, 2–12 items. Every item needs a `zoneId` that exists. Ids are short stable strings (cuid slices). |

`QuizAttempt.answers` (Json) stays keyed by `questionId`:
- MCQ: `optionId` · SHORT_ANSWER: `string` · TRUE_FALSE: `boolean` · FILL_BLANK: `string[]` (index = blank order) · DRAG_DROP: `{ [itemId]: zoneId }`

Also store per-question results on submit so the results page doesn't re-grade: `answers: { [questionId]: { value, points, correct } }`. If this changes the current shape, include a backward-compatible reader.

Migration: additive only (new enum values plus 2 columns with defaults). Existing questions are unaffected.

## 2. API

- `POST /api/quizzes/:quizId/questions` and `PATCH /api/questions/:id` accept `type` + `config`. Validate by type; return 400 with a clear message (e.g. "Blank 2 has no answer", "Item 'Booking the team offsite' has no zone").
- Changing type in the builder: the frontend sends the new `type` + fresh `config`. The backend deletes the question's `Option` rows when the type is no longer MCQ.
- **Learner fetch** (`GET /api/quizzes/:id` for learners) must **strip answers**:
  - TRUE_FALSE: send no `correct`
  - FILL_BLANK: send `template` and the blank count only
  - DRAG_DROP: send `zones` and `items` without `zoneId`, **with items shuffled** per attempt (seed = attempt id so a refresh keeps the same order)
- `POST /api/quizzes/:id/attempts/:attemptId/submit` does all grading **on the server** (logic below).

## 3. Scoring logic (backend `services/quiz.service.ts`)

```ts
const norm = (v: unknown, caseSensitive: boolean) => {
  const t = String(v ?? '').trim().replace(/\s+/g, ' ');
  return caseSensitive ? t : t.toLowerCase();
};

function grade(q: Question, value: unknown): number /* 0..1 */ {
  switch (q.type) {
    case 'MCQ':          return q.options.find(o => o.isCorrect)?.id === value ? 1 : 0;
    case 'SHORT_ANSWER': return gradeShort(q, value);            // existing logic, unchanged
    case 'TRUE_FALSE':   return value === q.config.correct ? 1 : 0;
    case 'FILL_BLANK': {
      const vals = Array.isArray(value) ? value : [];
      const hits = q.config.blanks.filter((b, i) =>
        b.answers.some(a => norm(a, q.config.caseSensitive) === norm(vals[i], q.config.caseSensitive))).length;
      return q.config.partialCredit ? hits / q.config.blanks.length
                                    : hits === q.config.blanks.length ? 1 : 0;
    }
    case 'DRAG_DROP': {
      const map = (value ?? {}) as Record<string, string>;
      const hits = q.config.items.filter(it => map[it.id] === it.zoneId).length;
      return q.config.partialCredit ? hits / q.config.items.length
                                    : hits === q.config.items.length ? 1 : 0;
    }
  }
}
// score % = round( Σ grade(q) × q.points / Σ q.points × 100 ); passed = score >= quiz.passMark
```

Rules:
- Unanswered = 0 points. For drag and drop, items left in the card tray count as wrong.
- Fill in the blanks: trim and collapse spaces always; ignore letter case unless `caseSensitive`. No fuzzy matching.
- Partial credit is **off by default** for both new types (all-or-nothing, like MCQ).
- "Correct" in the review = full points. With partial credit, show `Partly correct` (amber pill) when 0 < points < 1.

## 4. Admin UI — Quiz builder (`admin/courses/[courseId]/quiz/[lessonId]`)

**Type switch:** replace the 2-option segmented control with 5 options that wrap: Multiple choice · True / False · Fill in the blanks · Drag & drop · Short answer. Switching type keeps the question text and resets the answer settings (confirm first if the question already has any). The question list shows the type label in caps (e.g. `FILL IN THE BLANKS`).

**True / False**
- Two large pill buttons, True and False. Clicking one marks it correct (green border `#3FB984`, green tick circle, `#F1FAF5` fill), the same visual as marking an MCQ correct.
- Helper line: "Learners see True and False as two large buttons."

**Fill in the Blanks**
- "Sentence" monospace textarea. Header hint: "type [blank] where each gap goes". An "+ Insert [blank]" button adds ` [blank]` at the cursor (end of text is fine for v1).
- **Live preview** box (`off` background) titled "LIVE PREVIEW · WHAT LEARNERS SEE". It shows the sentence with each blank as a numbered blue underlined chip containing its first answer ("answer?" if empty).
- Warning (amber) when there are no `[blank]` tokens.
- **Correct answers:** one row per blank, generated from the token count: number tile · "Answer" input (red border if empty) · "Also accept (comma separated)" input → saved as `answers[]`.
- Toggles (same `Toggle` component): **Case-sensitive** (the helper text explains the current behaviour) and **Partial credit**.
- Rows are generated from the template, so adding or removing `[blank]` adds or removes answer rows. Keep existing values by index.

**Drag & Drop**
- **Drop zones:** grid of tinted zone cards (tints rotate mint → butter → lavender → light blue, matching the learner view). Each has an inline-editable name, an item count and remove ✕. "+ Add zone" is hidden once there are 4. Removing a zone clears that zone from its items (they show "Choose a zone").
- **Draggable items:** list of cards. Each has a drag handle (reorders with `@dnd-kit`), an inline text input, remove ✕, and a "Goes in" row of zone pills. The selected pill is filled with the zone's ink colour. Cards without a zone get a red border and a "Choose a zone" label. "+ Add item" button.
- Helper line: "Items are shuffled for each learner. On phones, learners tap a card and then tap a zone."
- **Partial credit** toggle.
- Save is disabled with an inline error while any item has no zone or any zone name is empty.

## 5. Learner UI — Quiz player (`learner/courses/[courseId]/quiz/[lessonId]`)

All types sit inside the existing question card, under the "Question N · {type label}" line and the H2 question text. Previous / Next / Submit and the navigator are unchanged. The navigator counts a question as "answered" using the per-type rule below.

**True / False**: 2-column grid of **pill** buttons (`border-radius: 999px`, 18px padding, 18px bold label). Each has a round icon tile (✓ for True, ✕ for False) styled like the MCQ letter tiles. Selected state = MCQ selected state (accent border, `tint` fill, accent icon tile). Answered = a boolean is chosen.

**Fill in the Blanks**
- The sentence renders in an `off` rounded panel (19px, semibold, line-height 2.4). Each `[blank]` becomes an **inline** input: white, 2.5px bottom border (`#BFCDE0` empty → accent when filled), accent text, and a small numbered tag in front (grey → accent when filled). The width grows with the text (min 120px).
- Hint line below: "Capital letters don't matter, but spelling does." (or the case-sensitive version).
- Tab moves between blanks. Each input has `aria-label="Blank N"`. Answered = at least one blank filled. Warn in the submit dialog if some blanks are empty.

**Drag & Drop**
- Top row: instruction text + "X of N placed" pill.
- **Card tray:** dashed rounded panel holding unplaced cards (white chips with a ⋮⋮ grip). It is also a drop target, for undoing a placement.
- **Zones:** responsive grid (`minmax(170px,1fr)`) of tinted zone cards with a title, a count badge and the placed cards. Empty zones say "Drop cards here".
- **Desktop:** HTML5 drag & drop or `@dnd-kit` (preferred, since it also handles touch and keyboard). While dragging, the dragged card fades to 40% and every drop target shows a dashed border in its ink colour.
- **Mobile / touch fallback (required):** tap a card to select it (accent border + 4px `#DCEAFB` ring). The instruction changes to "Now tap a group to place the selected card.", and each zone shows a dashed "Tap to place here" target. Tap a zone to place the card. Tap the tray to return a selected placed card. Tapping the selected card again deselects it.
- Keyboard: cards are focusable; Enter/Space selects; arrow keys or Tab move to a zone; Enter places.
- Answered = at least one card placed.

**Results → Review your answers:** add the type to the label (e.g. "Drag and drop · Incorrect").
- True / False: "Your answer: True".
- Fill in the blanks: "1. outcome   2. check-in" for both your answer and the correct answer.
- Drag and drop: "3 of 5 cards in the right group". The correct answer lists each zone with its items, e.g. "Delegate it: Weekly status report, Booking the team offsite · Keep it: …".

**Quiz start screen:** the Questions tile subtitle shows the type mix (e.g. "5 question types"). The Pass mark tile shows "X of N correct", worked out from `passMark` and the question count.

## 6. Acceptance checklist
- [ ] Create one of each new type in the builder, save, reload: everything persists
- [ ] Fill in the blanks: adding or removing `[blank]` in the sentence updates the answer rows and the live preview immediately
- [ ] Drag and drop: removing a zone flags its items; you can't save until they're fixed
- [ ] The learner API response contains **no** correct answers for any type (check the network tab)
- [ ] Drag and drop works with a mouse, on a phone (tap, tap) and with the keyboard only
- [ ] Grading: "Outcome " / "outcome" is correct when case-insensitive and wrong when case-sensitive; an alternative answer is accepted
- [ ] Partial credit on: 3 of 5 items right → 0.6 points; off → 0
- [ ] Old MCQ and short-answer quizzes and past attempts still load and show correctly
