# Phase 6 — Admin operations & finance

> Drawers, dialogs, row menus, empty states and the date range picker for these pages are in **phase 6b** (`NEXT Admin States.dc.html`). Phase 6b also replaces the Transactions "Failed" tab with Abandoned + Needs review.

**Mockup:** `NEXT Admin Pages.dc.html` → Dashboard, Reviews, Enrollments, Users, Certificates, Finance, Transactions. Tweak `role = finance` shows the Finance-user sidebar (Finance section only).

## Pages
1. **Admin dashboard** (`admin/dashboard`) — date + "Good morning, {name}", date-range button, "+ New course". 4 pastel KPI cards (Revenue this month + delta, New enrollments with paid/free split, Active learners 30d, Published courses + drafts). Enrollments chart (12 weekly stacked bars paid/free — use `recharts` or CSS bars). "Needs attention" list (drafts, reviews to moderate, failed payments, courses without image — each links to a filtered page). Top courses table (enrolled, revenue, rating, completion bar). Recent enrollments list (initial avatar, course, payment pill, relative time).
2. **Reviews** (new `admin/reviews`) — avg rating + count, segmented All/Pending/Published/Hidden. Review rows: avatar, name, stars, course · date, comment, status pill, action (Approve / Hide / Restore).
3. **Enrollments** (`admin/enrollments`) — restyle to DataTable: learner (avatar, name, email), course, payment pill, progress bar + %, enrolled date, completed date. Filters: search, course, payment status. Export CSV.
4. **Users** (`admin/users`) — role segmented tabs (All/Learners/Admins/Finance), search, status select, "+ Add staff user" (existing dialog, restyled). Columns: user, role pill, sign-in (Google/Email), status dot, courses, joined, row menu.
5. **Certificates** (`admin/certificates` — currently placeholder) — header with totals + "Certificate template" and "Issue manually". Searchable table (mono certificate number, learner, course, issued). Selecting a row shows a sticky preview card with Download PDF, Resend to learner, Revoke (confirm dialog).
6. **Finance overview** (`finance/dashboard` — placeholder) — 4 KPI cards (Revenue this month, YTD + YoY, Transactions, Refunds). Monthly revenue bars (current month accent, others tint-mid, value labels). Revenue by course horizontal bars. Year select + Export report.
7. **Transactions** (`finance/transactions` — placeholder) — status segmented (All/Completed/Pending/Failed/Refunded), search (learner/course/Stripe ID), date range, Export CSV. Columns: date, Stripe ID (mono), learner, course, amount, status pill.

## Finance layout
`app/finance/layout.tsx` uses the same admin shell with the Finance-only sidebar and read-only UI (no create/edit buttons). ADMIN users reach the same pages from the admin sidebar's Finance section.

## Delete / replace
- Old admin dashboard "Quick actions" card and plain stats
- All remaining placeholder pages (`admin/certificates`, `finance/*`, `admin/users/[userId]/edit` if unused)

## Acceptance checklist
- [ ] Dashboard numbers match the database (spot-check 3)
- [ ] "Needs attention" links land on correctly filtered pages
- [ ] Approving/hiding a review updates the course rating on the public page
- [ ] Revoking a certificate hides it from the learner and the verify page
- [ ] Finance user can't reach any `/admin` content page (server-side role check)
- [ ] CSV exports open correctly in Excel/Sheets
