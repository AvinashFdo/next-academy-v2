# Phase 3 — Admin content tools

**Mockup:** `NEXT Admin Pages.dc.html` → Courses, Course form, Curriculum, Quiz builder, Categories, Instructors.

## Admin shell (`app/admin/layout.tsx`, `components/layout/Sidebar.tsx`)
- Light sidebar (248px, `header` background, right border). Logo top. Sections: **Overview** (Dashboard) · **Content** (Courses, Categories, Instructors, Reviews + pending-count badge) · **Learners** (Enrollments, Users) · **Credentials** (Certificates) · **Finance** (Finance, Transactions). Active item = white card with subtle ring + tinted icon tile.
- User card at the bottom (initial avatar, name, role, sign-out).
- Sticky top bar in the content area: breadcrumb ("Content / Courses"), global search field (⌘K hint), notifications bell.
- Content background `off`, max width 1360px, padding 26px 28px.
- Mobile: keep the existing Sheet drawer pattern, restyled.

## Pages
1. **Courses list** (`admin/courses/page.tsx`) — header with count + "New course". Filters: search, category select, type select, status segmented control (All/Published/Draft/Unpublished). DataTable columns: course (thumb 52×38, title, "Category › Sub · N lessons") · price (+ struck compare-at) · status pill · featured star (click toggles via `PATCH /featured`) · enrolled · rating · actions (Edit, Curriculum). Pagination footer.
2. **Course form** (`admin/courses/create`, `[courseId]/edit`, `components/admin/CourseForm.tsx`) — title row with status pill + "Preview ↗ / Save draft / Save & publish". Tabs: Details | Curriculum. Left column cards: Basics (title, URL slug with prefix, short description with counter, full description) · Category & level (category, sub-category filtered by category, duration, level buttons) · Pricing (Free/Paid segmented; price + optional compare-at with live "course page preview" line) · Instructor (toggle; when on, instructor picker card + "Manage instructor profiles →") · Course page content (chip tabs for Learning outcomes, Highlights, Who it's for, Entry requirements, Course includes, FAQs — each a sortable list with add/remove). Right sticky column: Publishing (status, Featured toggle), Course image (preview, replace/remove, size hint), summary tiles (modules, lessons, total duration, quizzes).
3. **Curriculum builder** (`[courseId]/builder`) — module cards (drag handle, number tile, title, "N lessons · M min", rename, menu) containing lesson rows (drag handle, title, content-type tags Video/Resources/Interactive/Quiz, duration). "+ Add lesson" per module, "+ Add module" at the end. Drag to reorder lessons within/between modules and reorder modules (`@dnd-kit` or existing). Right sticky **lesson editor**: title, description, duration (min), Video URL / Embed code toggle, resources list + dropzone, interactive URL, quiz panel (attached → "Edit quiz", none → "+ Add quiz"), Save lesson, Delete.
4. **Quiz builder** (`[courseId]/quiz/[lessonId]`) — back link, title, Save. Settings row: title, pass mark %, time limit min. Left: question list (number tile, text, type label, selected state), "+ Add question". Right: editor with Multiple choice / Short answer segmented, question textarea, options with click-to-mark-correct circle (green state) + remove + "+ Add option"; short answer → expected answer field. Delete / Duplicate question. Keep all existing quiz logic; this is a re-layout.
5. **Categories** (new `admin/categories/page.tsx`) — left: sortable category list (colour tile, name, "N courses · N sub-categories"). Right: editor (name, slug, description "shown in the Explore courses menu", colour swatches from the 4 tints, sub-category list with counts + add/remove, Delete / Save).
6. **Instructors** (new `admin/instructors/page.tsx`) — header note "Optional per course". Card grid: tinted photo panel (arch-cropped photo), name, title, "N courses · ★ rating", Edit profile. Add/Edit in a dialog: photo upload, name, title, bio.

## Delete / replace
- Old dark `bg-brand-navy` sidebar styling
- Free-text category input and required instructor input in `CourseForm.tsx`
- Flat lesson list in the builder

## Acceptance checklist
- [ ] Create a course end-to-end: category + sub-category, no instructor, paid with compare-at, featured, 2 modules × 2 lessons with durations, one quiz
- [ ] Drag-reorder lessons across modules persists after refresh
- [ ] Toggling instructor off saves `instructorId = null`
- [ ] Categories and instructors CRUD work; deleting a category in use shows an error
- [ ] Tables scroll horizontally on small screens instead of squashing
