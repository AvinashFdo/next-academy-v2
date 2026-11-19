# Phase 13: UI completion

The last set of pages and components: About, Contact, the Legal template, the certificate verify lookup, the admin search palette and notification dropdown, learner reviews, and admin moderation of edited reviews.

**Mockups:** `mockups/Altitude UI Completion.dc.html` is the canvas. Every page is shown at desktop (1280) and mobile (375). The dashed bars above each pair switch states, and most frames work in Play (forms validate, the palette filters and takes arrow keys, review buttons open the modal).

The canvas imports these components. Each one is the spec for its screen:

| File | What it is |
|---|---|
| `P13Header.dc.html` / `P13Footer.dc.html` | Public header and footer used by the four public pages (footer adds Contact, Terms of use, Privacy policy and "Verify a certificate" links) |
| `P13About.dc.html` | About page |
| `P13Contact.dc.html` | Contact page, prop `view` |
| `P13Legal.dc.html` | Legal template, props `doc`, `tocOpen`, `active` |
| `P13Verify.dc.html` | Verify lookup, prop `view` |
| `P13Admin.dc.html` | Admin shell with the ⌘K palette and the bell dropdown, props `device`, `overlay`, `paletteView`, `bellView` |
| `P13Reviews.dc.html` | Course page reviews section, prop `variant` |
| `P13ReviewModal.dc.html` | Write / edit review modal and delete confirm, props `mode`, `view` |
| `P13Completion.dc.html` | Course completion moment with review prompt |
| `P13Dashboard.dc.html` | Learner dashboard "My courses" with "Leave a review" |
| `P13AdminReviewEdit.dc.html` | Admin Reviews page with the edited-review compare drawer, props `device`, `view` |

Responsive behaviour is written with container queries in each component, so the breakpoints in the mockup are the ones to build (`md` 768 and `lg` 1024 in Tailwind are close enough; the mockup switches at 560, 760 to 900 and 1000 depending on the block).

---

## 0. Rules for this phase
- Tokens, type scale, radii, control sizes and components are unchanged from the design rules. Reuse `Button` (`sm` 32 / `md` 40 / `lg` 48), `StatusPill`, `EmptyState`, `ConfirmDialog`, `Drawer` and the input styles.
- **Copy:** UK English. **No em dashes or en dashes in any user-facing text**, including emails, page titles, meta descriptions, error messages and alt text. Use a comma, a full stop, a colon or "to" ("1 to 2 working days", "20 to 1000 characters"). Add a lint check (see Acceptance).
- `lg` (48px) controls are used only for the public hero CTAs (About hero and final CTA) and the verify lookup field and button. Contact form controls are `md` (40px). Form inputs use 16px text so iOS doesn't zoom.
- Icons in the mockups are text glyphs. Swap in the matching Lucide icons.
- Placeholder content to replace before launch: team names, roles and bios (About), postal address and company number (Contact), and all Terms and Privacy text. These are marked in the canvas.

---

## 1. About page: `/about`
Replaces the old dark-navy About page entirely. Delete the old component and its navy styles.

**Sections, in order:**
1. **Hero**: `#FFF` to `#EAF2FC` gradient. Eyebrow "About Altitude Learning Lab", H1 "Skills that lift your career to new heights." (second half in accent), intro paragraph, CTAs **Browse all courses** (primary lg) and **How it works** (outline lg, scrolls to `#how`). Right: framed photo (28px card, 12px padding, 20px image, `hero-2.jpg`) with two floating chips: "Certificates you can verify" and "4.8 average course rating" (the rating chip is hidden on mobile; pull the real average from the reviews API, round to 1 decimal).
2. **Mission**: two columns, eyebrow + H2 left; two paragraphs and three check bullets right.
3. **What makes us different**: `tint` band with the angled clip. Bento: one wide card (photo `experts-2.jpg` + "Taught by practitioners") spanning 2 columns, then four pastel cards (lavender, mint, butter, tint-strong). 3 columns on desktop, 2 under 1000px, 1 under 760px.
4. **How it works** (`id="how"`): four numbered step cards with `how-1` to `how-4` images, plus a **Browse all courses** outline button. 4 / 2 / 1 columns.
5. **Team**: `off` background, 4 cards with initials avatars on pastel tints (photo when available). Placeholder people: James Carter, Dr Eleanor Hart (matches the certificate signatory), Priya Nair, Tom Reid. 4 columns, 2 on mobile.
6. **Final CTA**: `tint-strong` 28px card, H2 "Ready to start climbing?", **Browse all courses** (primary lg) and **Contact us** (outline lg), framed `cta-portrait.png`. Buttons go full width on mobile.

**Meta:** title "About us | Altitude Learning Lab", description "Practical, expert-led online courses with certificates anyone can verify. Find out who we are and how Altitude works."

---

## 2. Contact page: `/contact`
**Layout:** hero band (eyebrow, H1 "Get in touch", intro), then a 1.5fr / 1fr grid that overlaps the hero by ~100px. Form card left; four info cards right. Under 860px the cards stack below the form.

**Form fields** (all required):
| Field | Control | Validation message |
|---|---|---|
| Your name | text, `autocomplete="name"`, max 100 | "Enter your name." |
| Email address | email, `autocomplete="email"` | empty: "Enter your email address." / bad format: "Enter an email address like name@example.com." |
| What's it about? | select: A course, My account or signing in, Payments and receipts, Certificates, Something else | "Choose a topic." |
| Your message | textarea, 6 rows, 20 to 2000 characters, counter "N / 2000" | "Your message needs at least 20 characters." |

Prefill name and email when the learner is signed in.

**States:**
- **Errors**: validate on submit only, then re-validate a field as it changes. Red banner at the top: "There are N problems with your message. Check the highlighted fields below." plus a message under each field, `aria-invalid` and `aria-describedby`. Move focus to the banner.
- **Sending**: button disabled with spinner and "Sending…".
- **Send failed**: red banner "We couldn't send your message. Please try again in a moment, or email us at support@altitudelearninglab.com. Your message is still here." All values kept.
- **Sent**: the card is replaced with a success panel: "Thanks, {firstName}. We've got your message.", copy-sent line, reference and topic, **Send another message** (outline) and **Browse all courses** (primary). Move focus to the heading.

**Info cards:** Email support (`support@altitudelearninglab.com`, a `mailto:` link), "We reply within 1 working day" (Monday to Friday, 9:00 to 17:30 UK time), FAQ (button **Read the FAQs**, links to the help centre FAQ page or `/faq`), Our details (placeholder address and company number).

**Backend:** see §8.1.

---

## 3. Legal page template: `/terms` and `/privacy`
One `LegalPage` component, content from MDX or Markdown files (`content/legal/terms.md`, `privacy.md`) with front matter `title`, `updated` (ISO date) and `summary`.

- **Header band:** breadcrumb (Home › title), H1, "Last updated {d MMMM yyyy}" pill (`<time datetime>`), segmented switch between Terms of use and Privacy policy (links, not tabs that hide content), intro paragraph.
- **"In short" box** at the top of the article (`tint`, 16px radius).
- **Desktop (over 900px):** grid `260px | minmax(0, 720px)`, gap 72. Table of contents in the left column, `position: sticky; top: 84px` (below the sticky header). Items are numbered, 14px / 600, with a 2px left rule; the current section gets an accent rule and a soft tint. Track the current section with `IntersectionObserver` (`rootMargin: "-84px 0px -70% 0px"`), and set `aria-current="location"` on it. "Back to top ↑" under the list.
- **Mobile:** the ToC becomes an "On this page · N sections" disclosure button (48px, `aria-expanded`, `aria-controls`) above the article. Tapping a link scrolls and closes it.
- **Headings:** H2 21 to 24px / 800, numbered in accent ("3."). `id` is a slug of the heading prefixed by the doc (`terms-buying-a-course`). Each has a `#` anchor link (`aria-label="Link to section 3, Buying a course"`), visible on hover or focus on desktop and always visible (70%) on mobile. `scroll-margin-top: 96px`.
- **Body:** 17px / 1.75 (16px on mobile), colour `body`, measure 720px, `text-wrap: pretty`. Lists use small accent dots.
- **End of article:** "Questions about this page?" card with **Contact us**, then "Back to top ↑".
- Smooth scrolling only when `prefers-reduced-motion` is not set.
- **Terms content:** includes a short "Reviews" section (id `terms-reviews`, between Acceptable use and Our content): "Reviews are moderated before they appear on a course page." The review modal's guidelines link points here.

---

## 4. Certificate verify lookup: `/certificates/verify`
A new page in front of the existing result page `/certificates/verify/[number]`.

**Layout:** hero band with eyebrow "Certificate check", H1 "Verify a certificate", intro, then a centred 720px card with the lookup form. Below: "Where to find the number" with three cards (on the certificate, scan the QR code, from a shared link). The first card reuses `CertThumb` with a highlight box over the number.

**Input:** label "Certificate number", placeholder `ALL-2026-004817`, 48px field and **Check certificate** primary lg button (stacked full width under 560px). `autocapitalize="characters"`, `spellcheck="false"`, `autocomplete="off"`. Helper text: "It starts with ALL, followed by the year and six digits. Capital letters and dashes are optional. You can also paste the full verify link."

**Normalise before validating:**
1. Trim. If it contains `certificates/verify/`, take the part after it.
2. Upper-case, remove spaces and any dash-like characters other than `-`, drop anything not `A-Z 0-9 -`.
3. If it's `ALL` + 10 digits without dashes, insert them: `ALL-YYYY-NNNNNN`.
4. Valid when it matches `^ALL-\d{4}-\d{6}$`. Write the normalised value back into the field.

**States:**
| State | What shows |
|---|---|
| Empty | Form only |
| Nothing entered (submit with empty field) | Field error "Enter a certificate number." |
| Invalid format | Field error "That doesn't look like a certificate number. It should look like ALL-2026-004817." |
| Checking | Field and button disabled, button spinner "Checking…" |
| Not found | Amber panel: "No certificate found for {number}", tips about 0/O and 1/I, "Contact us" link. Field stays editable. |
| Found | Green panel "Certificate found. Taking you to the result for {number}." with a "Go now" link, and `router.replace('/certificates/verify/{number}')` straight away |

- Revoked certificates count as **found**. The result page already shows "Revoked".
- Also accept `?number=` on this page and run the lookup on load, so a plain GET form works without JavaScript.
- Errors are announced through an `aria-live="polite"` region.
- Rate-limit the lookup (see §8.2) and show "Too many checks. Please wait a minute and try again." on 429.

---

## 5. Admin ⌘K search palette
**Open:** the top-bar search button (now a real `<button>` showing the placeholder and a `⌘K` hint; `Ctrl K` on Windows and Linux), the keyboard shortcut anywhere in admin, and the search icon in the mobile top bar. **Close:** Esc, clicking the overlay, or choosing a result.

**Desktop:** dialog 640px wide, `top: 84px`, 22px radius, 42% ink overlay, max height 620px. Rows:
1. Search row (58px): icon, borderless 17px input (`role="combobox"`, `aria-controls`, `aria-activedescendant`), spinner while searching, `Esc` key button.
2. Scope chips (32px): All, Pages, Courses, Learners, Transactions.
3. Results list (`role="listbox"`), grouped with 11px uppercase group labels. Up to 4 rows per group, plus "View all N" linking to the filtered list page (for example `/admin/users?search=lead`).
4. Footer (44px, `off`): key hints "↑ ↓ to move", "↵ to open", "Esc to close".

**Mobile:** full-screen sheet. 40px search field with a focus ring and a **Cancel** text button, scope chips scroll sideways, no key-hint footer.

**Rows:** 34px icon tile (tint by type: page grey, course blue, learner lavender, transaction mint), label with the match highlighted (`<mark>`, butter background, 800 weight), one meta line, optional amount and `StatusPill`. Active row: `tint` background and a `↵` hint.
- Pages: Dashboard, Courses, New course, Reviews, Users, Enrolments, Certificates, Transactions, Finance overview, Settings.
- Courses: title, status, "Category · N modules · N learners".
- Learners: name, email, "N courses". Opens the user's detail.
- Transactions: order ref, "Learner · Course", amount (`formatPrice`, 2 decimals), status (including Needs review). Matches on order ref, learner name or email, and course title. Opens the transaction drawer.

**States:**
- **Opened, no query:** "Recent" (last 3 items opened from the palette, kept in `localStorage`) and "Jump to" (first 7 pages).
- **Results:** as above. First row active.
- **Loading:** page matches show instantly (filtered on the client). The server groups show 4 skeleton rows under "Searching courses, learners and transactions", plus the spinner in the input. Debounce 200ms, cancel stale requests with `AbortController`, and only show the skeleton if the request takes longer than 150ms.
- **No results:** "No results for “{query}”" with a hint: "Try a course title, a learner's name or email, or an order reference like ORD-2026-01842."
- **Keyboard:** ↑ / ↓ wrap through all rows across groups, ↵ opens the active row, ⌘ ↵ opens it in a new tab, Esc closes. Hovering a row makes it active. Focus returns to the trigger on close.
- **Roles:** Finance users only get Transactions, Finance overview and Dashboard results. Hide the other scope chips for them.

Build with shadcn `Command` (cmdk) inside `Dialog`.

---

## 6. Admin notification dropdown (bell)
**Bell button:** 40px, top bar, right of search. `aria-label` "Notifications, N items need attention" (or "nothing needs attention"). **Count badge:** 20px red (`danger`) pill, white 11px / 800, 2px ring in the top-bar colour, offset to the top right; shows "9+" over nine; hidden at zero.

**Dropdown:** 420px wide, aligned to the bell's right edge, 18px radius, floating shadow, max height 600 with the list scrolling. Mobile: full-width panel under the 60px top bar, rounded bottom corners, overlay below.
- Header: "Needs attention" + red "N items" pill + close ✕ (sm).
- Groups, in this order, each with a label, a count pill and a link to its list page:

| Group | Each row | Row links to | Group link |
|---|---|---|---|
| Reviews to approve | "{name} reviewed {course}" + stars and the first ~60 characters. Edited reviews: "{name} edited their review of {course}", "Edit waiting · the current version stays public", linking to the compare drawer (§7.7) | `/admin/reviews?status=pending&id={id}` | Open Reviews |
| Payments to check | "{orderRef} · Amount mismatch" or "Duplicate payment" + detail line | Transactions with the drawer open (`?review=1&id={id}`) | Open Transactions |
| Certificates that failed | "{number} didn't render" + "{learner} · {course} · N attempts" | `/admin/certificates?id={id}` | Open Certificates |
| Draft courses | course title + "Draft · last edited N days ago" | the course builder | Open Courses |

- Show up to 3 rows per group. Relative times on the right ("40m", "3h", "2d").
- Footer: "Items clear by themselves once they're dealt with. Updated just now."
- **Empty:** mint check tile, "You're all caught up", "Nothing needs your attention right now. Reviews to approve, payments to check, certificate problems and draft courses will show here." No badge on the bell.
- **Loading:** 4 skeleton rows (first open only; later opens show cached data and refresh quietly).
- These are live counts, not messages. There's no read or unread state and no "mark all as read".
- **Roles:** Finance users only see Payments to check.
- Refresh the count on page load, on window focus and every 60 seconds.

---

## 7. Learner reviews

### 7.1 Rules
- **Learners never see moderation.** No status labels, no "pending" or "approval" wording, no review emails. Moderation is admin-only. The Terms page says reviews are moderated (§3).
- **Eligible to write a review:** enrolment is active (not removed, not expired) **and** at least one lesson is completed. One review per learner per course.
- **What the learner sees:** their own latest version, always, at the top of the reviews section as "Your review", with Edit and Delete. It shows there whatever its moderation state (new and waiting, published, edit waiting, hidden). After Keep previous it shows the public version again, so it always matches the course rating beside it. It is never repeated in the public list for them.
- **What everyone else sees:** only the published version. A new review appears once an admin approves it.
- **Editing a published review** keeps the published version public. The edit waits for moderation (§7.7) and replaces the public version only when an admin publishes it. Editing a review that was never published, or was hidden, just updates the waiting review.
- **Deleting** removes it for good (soft delete is fine), takes it off the course page straight away and recalculates the course rating. The learner can write a new one.
- Rating: whole numbers 1 to 5. Comment: 20 to 1000 characters after trimming. Strip HTML. Show reviewer names as first name plus last initial.
- Course rating and counts only include published versions.

### 7.2 Course page reviews section
Reviews tab on the course page: summary column (average, stars, "Based on N reviews", 5 to 1 star distribution bars) and the list column. Under 820px the summary sits above the list. The top of the list shows one of these, depending on the signed-in learner:

| Learner | Top of the list |
|---|---|
| Eligible, no review | Tint panel: "How are you finding {course}?", "Share your experience to help other learners choose the right course.", **Write a review** (primary) |
| Enrolled, no lesson completed | Off panel: "You can review this course after your first lesson", "Complete at least one lesson, then come back here to share what you think.", **Start learning** (outline). Use **Continue learning** if they have started a lesson. |
| Enrolment no longer active, no review | Off panel: "Reviews are open to learners with active access", "Your access to this course has ended, so you can't write a review right now." |
| Has a review | "Your review" card (`#F7FAFE`, 1.5px `tint-mid` border, 22px radius): avatar, "Your review", "Posted {d MMM yyyy}" or "Edited {d MMM yyyy}", stars, comment, **Edit** (sm, outline-light) and **Delete** (sm, danger text). No status pill and no note. |
| Guest, or not enrolled | Nothing extra |

- A learner whose access has ended but who already has a review still sees "Your review". Edit and Delete stay available.
- List rows: avatar initials, name, date, stars, comment. Sort select (Most recent, Highest rated, Lowest rated) and **Show more reviews** (appends 10). Exclude the signed-in learner's own review from the list.
- After deleting: toast "Your review was deleted." and the eligible panel returns.

### 7.3 Write / edit review modal
- Dialog 560px, 22px radius, 42% overlay. Mobile: bottom sheet, top corners rounded, Cancel and Submit side by side at full width.
- Header: course thumbnail (64 × 40), title "Write a review" or "Edit your review", course name, close ✕.
- **Rating:** `fieldset` with legend "Your rating", five 44px star buttons as a `radiogroup` (each `role="radio"`, `aria-label` "4 stars, Very good"). Hover previews; arrow keys move. Label next to the stars: "Select a rating" or "{n} out of 5 · {label}", labels Poor, Fair, Good, Very good, Excellent.
- **Comment:** label "Your review", textarea 6 rows, `maxlength=1000`, placeholder "What did you like? What could be better? Would you recommend it to others?". Under it: left "At least 20 characters" / "{n} more characters needed"; right counter "{len} / 1000" (`aria-live="polite"`, turns amber from 950).
- Note under the field: "Reviews are public and show your first name and initial. Please follow our review guidelines." (links to `/terms#terms-reviews`).
- No edit-mode note. Editing looks the same as writing, with the fields prefilled.
- **Validation on submit:** "Choose a star rating." and "Your review needs at least 20 characters."
- **Submitting:** all controls disabled, button spinner "Submitting…" / "Saving…".
- **Error:** red banner "We couldn't save your review. Check your connection and try again. Your rating and comment are still here."
- **Success (new):** check tile, **"Thanks for your review!"**, "Your review helps other learners choose the right course. You can edit or delete it at any time from the course page.", **Done**.
- **Success (edit):** "Changes saved", "Your review has been updated. You can change it again at any time from the course page.", **Done**.
- **Delete confirm** (`ConfirmDialog`, danger): "Delete your review?", "Your rating and comment will be removed from {course}. You can write a new review at any time.", Cancel / **Delete review**.
- If the learner closes the modal with unsaved text, ask "Discard your review?" first.

### 7.4 Course completion moment
Shown once when the course is completed (the existing completion screen in the player). Focus bar with a green full progress line and a "100% complete" pill. Centre: mint check tile, eyebrow "Course complete", H1 "You've completed {course}", "Well done, {firstName}. Your certificate is ready to download and share."
- **Left card:** certificate thumbnail in an `off` well (shows the Phase 12 placeholder until `thumbnailUrl` exists), "Certificate of completion", "Issued {date} · {number}", **Download PDF** (primary) and **Share** (outline).
- **Right card (butter):** "How was the course?", explainer line, five 48px star buttons ("Tap a star to start your review"), **Write a review** (dark) and **Maybe later** (ghost). Tapping a star opens the modal with that rating selected.
- After submitting: "Thanks for your review!", "It helps other learners choose the right course. You can see, edit or delete it on the course page at any time.", **View your review** (links to `#reviews`). After "Maybe later": "You can leave a review whenever you're ready from your dashboard or the course page."
- Don't show the review card if the learner already has a review for this course.
- Under the cards: **Back to my dashboard** and **Browse more courses** (outline-light).
- Mobile: cards stack, certificate first.

### 7.5 Learner dashboard
On "My courses" cards:
- Completed, not reviewed: **View certificate** (outline-light) + **Leave a review** (outline, star icon). Opens the modal.
- Completed, reviewed: **View certificate** only, plus a neutral tint pill "★ You reviewed this course", whatever the review's moderation state.
- In progress: **Continue** (primary), no review action.
On mobile, cards become rows (104px image left, text right, buttons full width under them).

### 7.6 Emails
There is **no** learner email for reviews. The "Your review is now live" (`review-published`) template from the first version of this phase is removed: don't build it and don't add it to the Emails mockup.

### 7.7 Admin: moderating an edited review (`/admin/reviews`)
Mockup: `P13AdminReviewEdit.dc.html`, canvas section 08. Builds on the Phase 10 Reviews page; new-review moderation (Approve / Hide) is unchanged.

**List:** an edited review stays in its current status (normally Published) and also counts in the **Pending** tab. Its row shows the status pill plus a lavender **Edit waiting** pill (`#E9E4FB` / `#4B3AA8`) and a 3px lavender left edge. The Phase 10 Pending empty state still applies.

**Drawer:** opens on row click. 720px wide on desktop (wider than the standard 470px drawer so the versions sit side by side); full screen on mobile, versions stacked.
- Header: Published + Edit waiting pills, "Edited review by {learner}", "{course} · published {date} · edited {date, HH:mm}", close ✕.
- Info strip (`tint`): "The current version stays on the course page until you publish the edit. {firstName} isn't told what you decide."
- Change chips: "Rating {old} → {new}" (warning tone, only if changed), "Comment changed" (only if changed). **Highlight changes** switch (on by default).
- Two cards: **Currently public** (white, border) and **Edited version** (`#FBFAFF`, 1.5px `#CFC6F5` border). Each shows the stars, "{n} out of 5", the comment and its character count. With highlighting on, a word diff marks removed words in the public card (`<del>`, danger-bg, strikethrough) and added words in the edited card (`<ins>`, success-bg with a green underline). Use `diff-words` from the `diff` package; compare case-insensitively.
- Details: learner name and email, course progress, history ("Approved by {admin} on {date} · N edits").
- Footer: **Hide** (danger text, left), **Keep previous** (outline-light) and **Publish edit** (primary) on the right. Full width on mobile.

**Actions:**
| Action | Result | Toast |
|---|---|---|
| Publish edit | Edited version becomes the public one; rating recalculated | "Edit published. The course page now shows the new version." |
| Keep previous | Edit declined; the current public version stays | "Edit declined. The previous version stays on the course page." |
| Hide | Inline red confirm in the drawer footer: "Hide this review?", "Both versions stop showing on the course page and the rating is recalculated. {firstName} can still see and edit their review.", optional internal note, Cancel / **Hide review**. Status becomes Hidden. | "Review hidden from the course page." |

- Every toast has **Undo** for 10 seconds.
- In every case the learner keeps seeing their latest text as "Your review" and gets no message. If they edit again after **Keep previous** or **Hide**, it comes back as Edit waiting.
- Record who decided and when in the review's history.
- The bell (§6) lists edits as "{name} edited their review of {course}" with "Edit waiting · the current version stays public", linking straight to this drawer.

---

## 8. Backend notes
This file is the only place these changes are written down for this phase.

### 8.1 Contact
- `POST /api/contact` `{ name, email, topic, message }`. Validate as in §2 with zod. Add a hidden honeypot field and rate-limit to 5 per IP per hour.
- Store in a new `contact_messages` table (`id`, `reference` like `CT-104827`, `name`, `email`, `topic`, `message`, `user_id` nullable, `created_at`). Send it to `SUPPORT_EMAIL` with Reply-To set to the sender, and send the sender a short copy (Phase 11 layout, "We've got your message", reference, topic, their message as a `quote`).
- Returns `{ reference }`.

### 8.2 Certificate lookup
- `GET /api/certificates/lookup?number=` returns `200 { number }` when it exists (valid or revoked) and `404` when not. No personal data in this response.
- Rate-limit to 30 per IP per minute (429).

### 8.3 Admin search
- `GET /api/admin/search?q=&scope=` (q at least 2 characters) returns `{ courses: [], learners: [], transactions: [], totals: { courses, learners, transactions } }`, 4 per group.
- Case-insensitive `ILIKE` on course title; learner first name, last name, full name and email; transaction order ref, learner name and email, and course title. Add trigram indexes if it's slow.
- Role-scoped on the server: Finance gets transactions only.

### 8.4 Needs attention
- `GET /api/admin/attention` returns the four groups with `count` and the first 3 items each, plus `total`. Role-scoped.
- Sources: reviews where `status = pending` or `pending_at IS NOT NULL` (edits); payments where `review_reason IS NOT NULL AND reviewed_at IS NULL` (Phase 10); certificates where the render job has failed (add `render_status` `pending | done | failed`, `render_attempts`, `render_error` to `Certificate`, set by the Phase 12 render job; retry up to 3 times before marking failed); courses where `status = draft`.
- Cache for 30 seconds per role.

### 8.5 Reviews
- Learner routes: `POST /api/courses/:courseId/reviews`, `PATCH /api/reviews/:id`, `DELETE /api/reviews/:id`, `GET /api/courses/:courseId/reviews/mine`.
- `POST` checks eligibility on the server (active enrolment and at least one completed lesson) and returns `403` with `code: "not_eligible"` otherwise, and `409` if a review already exists. New reviews start as `pending`.
- **Learner responses never include moderation fields.** `mine` returns `{ id, rating, comment, createdAt, editedAt }`: the text the learner should see now (see the order below).
- **Edits on a published review:** keep the public columns (`rating`, `comment`, `status = published`) and write the learner's text to new nullable columns `pending_rating`, `pending_comment`, `pending_at`. Set `edited_at`. `mine` returns the pending values when present. If the review is `pending` or `hidden`, a `PATCH` updates `rating` / `comment` directly.
- Admin actions on an edit: `POST /api/admin/reviews/:id/edit/publish` (copy pending into public columns, clear pending, recalculate), `.../edit/keep` (clear pending, store the declined text in `declined_comment`/`declined_rating` for the admin history only), `POST /api/admin/reviews/:id/hide` with optional `note` (status `hidden`, clear pending into the declined copies). Record `moderated_by`, `moderated_at` and an entry in a `review_events` history table.
- `mine` returns, in order: the pending values if an edit is waiting; otherwise, for a hidden review, the learner's latest text (the declined edit if there is one); otherwise the public values. A declined edit is never shown to the learner when a public version exists, because the course rating beside it would then disagree with the stars they see. It stays visible to admins in the review history.
- `GET /api/admin/reviews` adds `editWaiting: boolean` and the pending fields; the Pending tab count includes edits.
- Course rating and counts only include `published` reviews' public columns.
- No review emails. Remove any `review-published` template or trigger if it was started.
- `GET /api/learner/courses` adds `hasReview` and `canReview` per course for the dashboard and completion screen.

---

## 9. Accessibility
- All controls are real buttons, links and inputs with labels. Icon-only buttons have `aria-label`.
- Dialogs trap focus, close on Esc and return focus to the trigger.
- Form errors use `aria-invalid` + `aria-describedby`; summaries use `role="alert"`; success panels use `role="status"`.
- The palette follows the combobox + listbox pattern with `aria-activedescendant`.
- The star rating is a radio group and works with arrow keys.
- Spinners and skeleton shimmer stop under `prefers-reduced-motion`.

## 10. Acceptance checklist
- [ ] About, Contact, Terms, Privacy and Verify match the mockup at 1280 and 375 with no horizontal scroll.
- [ ] The old dark-navy About page and its styles are gone.
- [ ] Contact: each validation message, sending, failed (values kept) and sent states work; support receives the message and the sender gets a copy.
- [ ] Legal: ToC is sticky on desktop and highlights the current section while scrolling; collapses on mobile; every heading has a working `#` link; deep links like `/terms#terms-certificates` land below the sticky header.
- [ ] Verify: empty, invalid, not found and found all behave as in §4; pasting a full verify URL works; `?number=` works without JavaScript; revoked numbers go to the result page.
- [ ] ⌘K / Ctrl K opens the palette from any admin page; arrows, Enter and Esc work; loading and empty states show; Finance users only see finance results.
- [ ] Bell badge shows the right total, hides at zero and shows 9+; each row and group opens the right page; empty and loading states show; Finance sees payments only.
- [ ] Reviews: no status labels or approval wording anywhere on learner pages. The learner always sees their latest review at the top with Edit and Delete; other visitors only see published versions; editing a published review keeps the old version public until an admin publishes the edit; delete recalculates the rating.
- [ ] Admin: an edited review shows Edit waiting and counts in Pending; the drawer compares rating and comment with highlighted changes; Publish edit, Keep previous (with Undo) and Hide (with confirm) behave as in §7.7; the learner is never notified.
- [ ] The Terms page has the "Reviews" section saying reviews are moderated.
- [ ] Modal: 1 to 5 whole stars, 20 to 1000 characters enforced on client and server; submitting, error and "Thanks for your review!" success states work; works with keyboard only.
- [ ] Completion screen shows the review prompt (not if already reviewed); a star opens the modal with that rating.
- [ ] Dashboard shows "Leave a review" only on completed, unreviewed courses.
- [ ] No review email is sent at any point.
- [ ] `grep -rnP "[\x{2013}\x{2014}]"` over `frontend/src`, `content/legal` and the email templates returns nothing (add it to CI).
- [ ] lint, typecheck and build pass.
