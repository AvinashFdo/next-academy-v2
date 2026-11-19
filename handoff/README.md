# Altitude Learning Lab — Redesign Handoff

This folder contains everything needed to rebuild Altitude Learning Lab to match the approved redesign.
Copy the whole `handoff/` folder into the repo root (`next-academy-v2/handoff/`).

## What's inside

| File | Purpose |
|---|---|
| `backend-changes.md` | Every Prisma schema change, data migration and new/changed API endpoint. |
| `phases/phase-1-foundation.md` … `phase-9-paid-checkout.md`, `phase-6b-admin-states.md`, `phase-11-emails.md`, `phase-12-certificate.md`, `phase-13-ui-completion.md` | One brief per build phase: which mockup screens, which files to change/create/delete, acceptance checklist. |
| `mockups/` | The approved mockups. Open any `.dc.html` in a browser (keep `support.js` and `assets/` next to them). |
| `mockups/assets/brand/` | Logo files (horizontal, vertical, white versions). |

### Mockup files
- `mockups/Altitude Learning Lab Redesign v2.dc.html` — public site: Home, Courses (catalog), Course detail
- `mockups/NEXT Learner Pages.dc.html` — Sign in / Register / Forgot / Reset, Dashboard, Lesson player, Quiz + results, Certificates, Profile
- `mockups/Altitude Purchase Flow.dc.html` — paid checkout canvas: enrol-card states, guest modal, checkout review, success (pending/confirmed), cancelled, purchase history + receipt. Uses `PFCheckout`, `PFSuccess`, `PFCancelled`, `PFReceipt` `.dc.html` (keep them alongside).
- `mockups/NEXT Admin Pages.dc.html` — Admin dashboard, Courses, Course form, Curriculum builder, Quiz builder, Categories, Instructors, Reviews, Enrollments, Users, Certificates, Finance overview, Transactions
- `mockups/NEXT Admin States.dc.html` — remaining admin states: transaction drawer + Needs review + date range picker + empty states, certificate Issue / Revoke / Resend, user row menu + Add staff, Enrol / Remove enrolment + Complimentary pill, Reviews empty + Show more, Finance Export report. Use the dashed **Mockup states** bar at the top to switch states (mockup-only).
- `mockups/Altitude Emails.dc.html` — all 14 transactional email templates (password reset, staff invite, password changed, purchase receipt, enrolment confirmation, refund confirmation, certificate issued / resend, finance alert, welcome, welcome with Google, verify email, email changed, account deactivated). Pick a template in the left rail; toolbar switches light/dark, HTML/plain text, desktop/mobile and merge fields. It is the source of truth for the markup (see `phases/phase-11-emails.md`).
- `mockups/Altitude Certificate.dc.html` — certificate redesign: the **Turn 2** section is the spec (2a PDF, 2b thumbnail, 2c social share image); Turn 1 is history. `mockups/CertThumb.dc.html` is the thumbnail component it uses (keep them together).
- `mockups/Altitude UI Completion.dc.html` and the `P13*.dc.html` components next to it: About, Contact, the Legal template (Terms and Privacy), the certificate verify lookup, the admin search palette and notification bell, learner reviews (course page section, write/edit modal, completion moment, dashboard) and the admin compare drawer for edited reviews. Each `P13` file is the spec for its screen; keep them together. See `phases/phase-13-ui-completion.md`.

Each mockup has a **black page switcher pill at the bottom** — that is mockup-only navigation, do not build it.
The Tweaks panel options (currency, role, googleUser, motion) are mockup-only too; they show states the real app must support.

## Build order (one phase at a time)

1. **Foundation** — design tokens, shared UI components, new public Navbar/Footer. No page rewrites.
2. **Backend & database** — all schema changes in one migration set + new endpoints.
3. **Admin content tools** — admin shell, Categories, Instructors, Courses list, Course form, Curriculum builder, Quiz builder.
4. **Public pages** — Home, Catalog, Course detail, Explore-courses mega menu.
5. **Learner area** — Auth pages, Dashboard, Lesson player, Quiz, Certificates, Profile.
6. **Admin operations & finance** — Admin dashboard, Enrollments, Users, Reviews, Certificates, Finance, Transactions.
7. **New question types** — True/False, Fill in the blanks, Drag & drop (admin quiz builder + learner quiz player + server grading).
8. **Module assessments** — optional MCQ assessment per module that gates the next module (curriculum builder row, assessment builder, player sidebar states, start / in progress / result).
9. **Paid checkout** — Stripe Checkout session, webhook-driven enrolment, checkout review / success / cancelled pages, enrol-card states, purchase history + receipts. Self-contained (its own schema changes are in the phase brief). Card entry is Stripe-hosted — no card form.
6b. **Admin states** (run after phase 9; it builds on phases 6 and 9. "Phase 10" is reserved for production hardening) — drawers, dialogs, row menus, empty states, date range picker and finance export on the phase 6 pages. Also standardises control sizes (`Button` sm/md/lg, 40px fields) across the whole app. Schema additions are in the phase brief.

11. **Transactional emails** (run after phase 9b, and after 6b/10 where noted) — shared email layout and render functions, the 14 templates in `mockups/Altitude Emails.dc.html`, the triggers for each, plain-text parts, finance alerts and a dev-only preview route. Self-contained: brief in `phases/phase-11-emails.md`; backend notes in `backend-changes.md` → Phase 11.
12. **Certificate redesign** (run after phase 11) — replaces the pdfkit certificate with an HTML/CSS template rendered to PDF, plus the thumbnail and social share image, name/course snapshots, a REVOKED admin copy and a backfill. Brief: `phases/phase-12-certificate.md`; backend notes in `backend-changes.md` → Phase 12.
13. **UI completion** (run after phase 12) — About, Contact (with its backend), Legal template, certificate verify lookup, admin search palette, notification bell, learner reviews with edit moderation. Brief: `phases/phase-13-ui-completion.md`; backend notes in `backend-changes.md` → Phase 13 and in the brief's §8.
Admin content tools come before public pages so real categories, instructors, modules and featured courses exist to render.

## Control sizes
Buttons, search fields, selects and date pickers must be the same height everywhere — see the design rules → Control sizes. The live site currently mixes sizes; phase 6b fixes this app-wide.

## Rebuild, don't restyle
Page phases (3–6) **replace each page's layout with the mockup's layout**, section by section, top to bottom. Do not keep old page structure (e.g. the old split hero with the dark dot-grid visual, dark navy bands, accordion player) and just recolour it. If an old component doesn't exist in the mockup, delete it. If a mockup section needs data the API doesn't have yet, build the section with seed/placeholder data and a `// TODO(data)` comment — never skip the section.

## How to run each phase

To start a phase (swap the phase number):

> Read `handoff/README.md`, `handoff/backend-changes.md` and `handoff/phases/phase-N-*.md`.
> Open the referenced mockup screens and match them closely (layout, colours, spacing, type, states).
> Implement phase N only. Use the existing stack and conventions (Next.js App Router, Tailwind v4, shadcn/ui, Express, Prisma).
> When done, run lint + typecheck + build for frontend and backend, then give me a checklist of what to test.

After each phase: run it locally → test the checklist → commit & push → next phase.
If something needs changing, fix it in the same phase before moving on.

## Open decisions
- **Currency** — **USD only**. Use `formatPrice()` everywhere (see the design rules → Currency).
- **Hero/marketing imagery** — supplied later by the marketing team. Keep placeholders in `frontend/public/images/marketing/` (filenames listed in phase 4).

## Brand
The product is now **Altitude Learning Lab** (replaces "NEXT Academy" everywhere: UI copy, page titles, metadata, emails, certificate PDFs, README). Logo files are in `mockups/assets/brand/` — see the design rules → Logo.
