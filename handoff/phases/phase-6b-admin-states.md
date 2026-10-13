# Phase 6b — Remaining admin states

Adds the drawers, dialogs, menus, empty states and pickers that phase 6 left out. Build on the phase 6 pages. **Don't create new routes.** Run after phase 9: the transaction drawer reads the phase 9 Transaction fields.

**Supersedes phase 6 in two places:**
- Transactions tabs are now All · Completed · Pending · Refunded · Abandoned · Needs review. **Failed is removed**: a failed card stays on Stripe's page, and the expired session becomes Abandoned.
- The two plain date inputs on Transactions are replaced by `DateRangePicker`.

Mockup: `mockups/NEXT Admin States.dc.html` (one file; bottom switcher = page, dashed "Mockup states" bar = state). Same tokens, table, pill, sidebar as `NEXT Admin Pages`. Dialogs: 22px radius, 42% ink overlay, header / body / footer with Cancel + primary right-aligned. Desktop only.

## Control sizes — must match everywhere (fix existing pages too)
The live site has buttons in different sizes. Use exactly two sizes, set by fixed `height` (never by vertical padding), `box-sizing: border-box`, `inline-flex` centred:
- **Default — 40px high.** Page-header buttons, primary/secondary buttons, dialog and drawer footer buttons, search fields, filter selects, the date-range trigger, dialog inputs and pickers, date fields, the top-bar bell. 14px / 700 text, 0 16px padding (fields 0 12px), radius 11px. 1.5px border on secondary buttons, 1px on search/select.
- **Compact — 32px high.** Buttons inside table rows, banners and popovers (Copy, Mark as reviewed, Approve/Hide), row ⋯ menus, dialog/drawer close ✕, segmented-tab items. 13px / 700 text, 0 12px padding, radius 9px.
- **Segmented tabs:** container is 40px (3px padding + 1px border around 32px items), so it lines up with search and filters on the same row.
- Build these once as shared `Button` (`size="md" | "sm"`), `SearchInput`, `Select`, `DateRangePicker`, then replace any one-off padded buttons on existing admin and learner pages.

## 1. Transactions — /finance/transactions
- **Tabs:** All · Completed · Pending · Refunded · Abandoned · Needs review (amber count badge).
- **Needs review flag:** amber `⚠ Needs review` pill next to the status pill, amber left edge on the row. Reasons: `amount_mismatch`, `duplicate_payment`.
- **Row detail drawer** (right, 470px, opens on row click): order ref, status, reason banner (when flagged; "Mark as reviewed" clears the flag), amount paid, original price → discount → (expected, if mismatch) → amount paid, copyable order ref / payment intent / checkout session, learner, course, card brand + last 4, paid date, status note. Footer: Download receipt (disabled until paid), disabled Refund + "Available soon".
- **Empty states:** one per tab, with the active date range shown. "All" offers "Show this year".
- **Date range picker:** presets (This month, Last 30 days, This year, Custom) + two-month calendar, Monday start, future dates disabled, today ringed. Clicking a day switches to Custom; Apply stays disabled until an end date is chosen.

## 2. Certificates — /admin/certificates
- New STATUS column (Valid / Revoked). A revoked certificate shows a red banner with date + reason in place of the actions.
- **Issue certificate:** learner picker (search), course picker (shows enrolment / progress), issue date, amber note that it bypasses completion rules.
- **Revoke:** summary, red warning (learner loses access, verify link stops working), required reason (inline error if empty; saved to audit log).
- **Resend:** confirms recipient name + email; links to Users to change the address.

## 3. Users — /admin/users
- **Row ⋯ menu:** Edit details · Change role › · Send password reset email · Deactivate / Reactivate. Disabled items stay visible with a reason:
  - own row: "You can't change your own role", "You can't deactivate yourself"
  - Google sign-in: "Signs in with Google — no password to reset"
  - inactive: reset disabled ("Reactivate the account first"); Reactivate shown in green.
- **Add staff user:** name, work email, role cards (Admin, Finance; Instructor disabled — instructors are profiles, not sign-ins), optional invite note. Invite expires after 7 days.

## 4. Enrolments — /admin/enrollments
- **Payment pills:** Paid (green), Free (blue), **Complimentary** (lavender `#E9E4FB / #4B3AA8`, caption "Added by {admin}"). A legend sits under the table. Add `Complimentary` to the payment filter.
- **Enrol a learner:** learner + course pickers. Courses the learner already has are disabled ("Already enrolled"). On a paid course: blue note "This enrolment will be complimentary — no payment is recorded." Not counted in revenue.
- **Remove enrolment** (row ⋯ menu): learner, course, progress, payment. Note: "Their payment record is kept, and no refund is issued." (Complimentary / Free get their own wording.) Progress is kept if they're re-enrolled.

## 5. Reviews — /admin/reviews
- Tabs show counts. Empty state per tab (All, Pending, Published, Hidden).
- Bottom of list: "Show more reviews" + "Showing X of Y" → loading (skeleton rows + disabled button) → end ("That's all N … reviews"). Page size 5 in the mockup; use 20 in the build.

## 6. Finance overview — Export report
- Dialog: period (This month, Last 30 days, This year, Custom with From / To), sections (Summary, Monthly revenue, Revenue by course), format CSV only.
- One section → single `.csv`; more than one → `.zip` of CSVs. Filename shown in the footer. Download is disabled when no section is ticked.

## Backend notes
- `payments.review_reason` (nullable enum) + `reviewed_at`, `reviewed_by`. Set in the Stripe webhook when `amount_total ≠ expected price`, or when a second paid session arrives for the same user + course.
- `payments.status` gains `abandoned` (from `checkout.session.expired`).
- `enrolments.source`: `purchase | free | complimentary`, plus `granted_by`.
- `certificates.revoked_at`, `revoked_by`, `revoke_reason`. The verify page shows "Revoked".
- `GET /finance/export?from&to&sections[]=…` returns CSV or ZIP.

## Shared components (`components/ui` / `components/admin`)
- `Button` — add `size="sm" | "md" | "lg"` (32 / 40 / 48). Default is `md`. Remove one-off padding classes from existing buttons.
- `SearchInput`, `Select` — fixed 40px.
- `SegmentedTabs` — 40px container, 32px items, optional count badge (`tone="warning"` for Needs review).
- `DateRangePicker` — presets + two-month calendar (shadcn `Calendar` `mode="range"`, `weekStartsOn={1}`, `disabled={{ after: today }}`). State lives in the URL: `?from&to&preset`.
- `Drawer` (right sheet, 470px), `ConfirmDialog` (header / body / footer, `tone="danger"` for Revoke and Remove).
- `EntityPicker` — searchable learner / course combobox with disabled rows plus a reason.
- `EmptyState` — icon tile, title, one line, optional action.
- `RowMenu` — ⋯ dropdown whose disabled items show a reason underneath (not a tooltip).

## Delete / replace
- Two `<input type="date">` on Transactions → `DateRangePicker`
- Transactions "Failed" tab and status filter
- Any admin "Load more" that resets scroll → "Show more" that appends

## Acceptance checklist
- [ ] Every button, search, select and date trigger on admin pages measures 40px (32px for compact). Check with devtools on 3 pages.
- [ ] Clicking a transaction row opens the drawer. Copy buttons copy and show "✓ Copied". Refund is disabled with "Available soon".
- [ ] A mismatched amount and a duplicate payment are both flagged by the webhook. They show the pill, the tab count and the banner. "Mark as reviewed" clears the flag and records who and when.
- [ ] Each Transactions tab and each Reviews tab shows its own empty state.
- [ ] The date range survives a reload (URL) and filters both the table and the CSV export.
- [ ] Issue / Revoke / Resend certificate work end to end. A revoked certificate's verify page says "Revoked". Revoke can't be submitted without a reason.
- [ ] User menu: you can't deactivate yourself or change your own role. Google users can't get a reset email. Inactive users show Reactivate.
- [ ] Add staff sends an invite. The link expires after 7 days.
- [ ] Enrolling a learner on a paid course creates `source = complimentary`. It doesn't appear in revenue and shows the Complimentary pill.
- [ ] Removing an enrolment keeps the Transaction and progress. Re-enrolling restores progress.
- [ ] Finance export: one section downloads a CSV, several download a ZIP. Download is disabled with nothing ticked. Totals match Finance overview.
- [ ] Reviews "Show more" appends the next page, shows loading, then the end-of-list line.
