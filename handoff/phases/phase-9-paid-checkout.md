# Phase 9 — Paid course checkout (Stripe Checkout)

Build the paid-course purchase flow end to end: enrol-card states, guest → checkout redirect, checkout review, Stripe hosted Checkout, success / pending / cancelled pages, webhook-driven enrolment, and purchase history with receipts.

**Mockup:** `handoff/mockups/Altitude Purchase Flow.dc.html` (canvas — pan/zoom; every frame has an id badge like `3a`). Screens 3–5 and the receipt are separate files so desktop and mobile are the same component at two widths:
`PFCheckout.dc.html`, `PFSuccess.dc.html`, `PFCancelled.dc.html`, `PFReceipt.dc.html`. Each has a `state` Tweak (top-right) to flip between its states.

The HTML is a **design reference**, not code to copy. Rebuild in the existing stack (Next.js App Router, Tailwind v4 tokens from the design rules, shadcn/ui, lucide-react, Express, Prisma, `stripe` ^22 already installed). Use tokens, not hex literals — hex values below are for matching only.

**Do NOT build a card form.** Card entry happens on Stripe's hosted Checkout page. We only build the screens before and after it.

UK English in all copy: "enrol", "enrolment", "enrolled", "cancelled".

---

## 0. Flow

```
Course page ──(guest)──► Guest enrol modal ──sign in / sign up / Google──┐
     │                                                                    ▼
     └──(logged in, not enrolled)──────────────────────► /checkout/[courseSlug]
                                                                │ "Continue to secure payment"
                                                                ▼
                                          POST /api/payments/checkout-session → Stripe Checkout (hosted)
                                                   │ paid                         │ back / cancel
                                                   ▼                              ▼
                              /checkout/success?session_id=…         /checkout/cancelled?course=[slug]
                              pending → confirmed (polls API)
                                                   ▲
                              Stripe webhook ──────┘ creates Enrolment + completes Transaction
```

Enrolment is created **only by the webhook**, never by the success page.

---

## 1. Backend

### 1.1 Prisma changes (one migration: `add_checkout_fields`)

`Transaction` (existing model, `schema.prisma` ~L448):

| Field | Type | Notes |
|---|---|---|
| `orderRef` | `String @unique` | Human reference, format `ALL-XXXX-NNNN` (4 uppercase alphanumerics excluding 0/O/1/I, 4 digits). Generate on create, retry on collision. |
| `stripeCheckoutSessionId` | `String @unique` | Set when the session is created. |
| `stripePaymentIntentId` | change to `String? @unique` | Not known until payment completes. |
| `originalAmount` | `Float` | `course.compareAtPrice ?? course.price` at time of purchase. |
| `discountAmount` | `Float @default(0)` | `originalAmount - amount`. |
| `amount` | existing | Charged total = `course.price`. |
| `receiptEmail` | `String` | User email at checkout. |
| `cardBrand` | `String?` | From the charge, e.g. `visa`. |
| `cardLast4` | `String?` | From the charge, e.g. `4242`. |
| `paidAt` | `DateTime?` | |
| `refundedAt` | `DateTime?` | |

Keep `currency` = `USD`. Snapshot prices on the transaction — receipts must not change if the course price changes later.

`Enrollment`: no new fields. Set `paymentStatus = PAID` and `stripePaymentIntentId` when created from a purchase; `REFUNDED` on refund.

### 1.2 Env

Backend `.env` (+ `.env.example`):
```
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
FRONTEND_URL=http://localhost:3000
```
Test mode = `STRIPE_SECRET_KEY.startsWith('sk_test_')`. The API exposes it (below) so the frontend banner never drifts from the real key.

Local webhooks: `stripe listen --forward-to localhost:5000/api/payments/webhook`.

### 1.3 `server.ts`

Mount the webhook with a **raw** body **before** `app.use(express.json())` (currently L63):
```ts
app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), stripeWebhook);
```

### 1.4 Endpoints (`payment.routes.ts` / `payment.controller.ts` / `payment.service.ts` — all currently empty stubs)

| Method & path | Auth | Purpose |
|---|---|---|
| `GET /api/payments/config` | public | `{ testMode: boolean }` |
| `POST /api/payments/checkout-session` | learner | Body `{ courseId }`. Returns `{ url }`. |
| `GET /api/payments/session/:sessionId` | learner (owner) | Status for the success page. |
| `POST /api/payments/webhook` | Stripe signature | See 1.5. |
| `GET /api/payments/me` | learner | Purchase history list. |
| `GET /api/payments/me/:transactionId` | learner (owner) | Receipt detail. |
| `POST /api/payments/me/:transactionId/email-receipt` | learner (owner) | Re-sends the receipt email. Rate-limit (existing limiter). |
| `GET /api/payments/me/:transactionId/receipt.pdf` | learner (owner) | PDF receipt (reuse the certificate PDF tooling; vertical logo at top). |

**`POST /checkout-session`** — validate, in order, returning `400` with a readable `error`:
1. Course exists, `status = PUBLISHED`, `type = PAID`, `price > 0`.
2. User role is learner (staff can't enrol — same rule as `EnrollButton`).
3. Not already enrolled → `409 { error: 'You're already enrolled in this course.', code: 'ALREADY_ENROLLED' }`.
4. If a `PENDING` transaction for this user + course exists with an unexpired session, return its session URL instead of creating a new one.

Create the `Transaction` (`PENDING`), then:
```ts
stripe.checkout.sessions.create({
  mode: 'payment',
  locale: 'en-GB',
  customer_email: user.email,
  client_reference_id: user.id,
  line_items: [{
    quantity: 1,
    price_data: {
      currency: 'usd',
      unit_amount: Math.round(course.price * 100),
      product_data: { name: course.title, images: [absoluteThumbnailUrl], description: course.shortDescription },
    },
  }],
  metadata: { userId, courseId, transactionId },
  payment_intent_data: { metadata: { userId, courseId, transactionId } },
  success_url: `${FRONTEND_URL}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
  cancel_url: `${FRONTEND_URL}/checkout/cancelled?course=${course.slug}`,
  expires_at: now + 30 min,
});
```
Save `stripeCheckoutSessionId` on the transaction. No Stripe coupons — the discount is already baked into `course.price`; `compareAtPrice` is display-only.

**`GET /session/:sessionId`** response:
```ts
{
  status: 'pending' | 'complete' | 'expired',
  receipt?: { orderRef, courseTitle, courseSlug, courseId, amount, currency, paidAt, receiptEmail },
  firstLessonId?: string   // for "Start learning"
}
```
`complete` only when the transaction is `COMPLETED` **and** the enrolment exists.

### 1.5 Webhook

Verify with `stripe.webhooks.constructEvent(rawBody, sig, STRIPE_WEBHOOK_SECRET)`; `400` on failure. Every handler must be **idempotent** (Stripe retries) — wrap in a Prisma transaction and no-op if already applied.

| Event | Action |
|---|---|
| `checkout.session.completed` (with `payment_status === 'paid'`) | Retrieve PI with `expand: ['latest_charge']`. Update Transaction → `COMPLETED`, `stripePaymentIntentId`, `cardBrand`, `cardLast4`, `paidAt`. Upsert Enrollment (`paymentStatus: PAID`). Send receipt email (existing `utils/email.ts`). |
| `checkout.session.expired` | Transaction → `FAILED`. |
| `charge.refunded` (full refund) | Transaction → `REFUNDED`, `refundedAt`. Enrollment → `paymentStatus: REFUNDED`; learner loses course access (treat `REFUNDED` like not enrolled in `/enrollments/check` and the player guard). |

Refunds are issued from the Stripe Dashboard (or the existing finance tools if they already call Stripe) — no learner-facing refund UI in this phase.

### 1.6 Receipt email

Subject: `Your receipt for {courseTitle}` · From: Altitude Learning Lab. Content mirrors the receipt modal (section 6): vertical logo, "You're enrolled!", course, amount paid, date, order reference, card ending, "Start learning" button → `/learner/courses/{courseId}/learn`.

---

## 2. Course detail — enrol card states (mockup 1a–1d)

File: `components/course/EnrollButton.tsx` (+ the price card that wraps it on `courses/[slug]/page.tsx`).

Delete the `toast.info('Payment checkout coming soon')` branch and the `Buy now - $X` label.

| State | Price block | Button | Helper line under button (13px, `subtle`, centred) |
|---|---|---|---|
| Guest, paid (1a) | `$149` 34px/800 · struck `$199` 16px `#969DAA` · `25% OFF` badge (sun bg, 11px/800, radius 6) | **Enrol now** (primary) → opens guest modal | "Opens sign-in, then straight to checkout" |
| Logged in, not enrolled, paid (1b) | same | **Enrol now** (primary) → `router.push('/checkout/' + slug)` | "Review your order before paying" |
| Enrolled (1c) | **no price**. Replace with progress: "35% complete" 15px/700, 8px ProgressBar, "8 of 12 lessons to go" | **Go to course** (primary, filled — not the old outline) → `/learner/courses/{id}/learn` | "Continue with Lesson N · {title}" (from `lastLessonId`) |
| Free (1d) | "Free" | **Enrol for free** (existing behaviour) | "No payment needed" |

- Thumbnail at the top of the card shows a "✓ You're enrolled" white pill (top-left, `success-text`, 12px/800) in the enrolled state.
- Discount badge and strikethrough only when `compareAtPrice > price` (existing rule).
- "What's included" list stays as is below (hidden in enrolled state).
- **Mobile (< 768px):** the card is replaced by a sticky bottom bar (white, radius 20 top, `border`, shadow `0 -12px 30px -18px rgba(20,35,70,.3)`, padding 12/16, safe-area inset). Left: price 22px/800 + struck compare-at 13px + "Lifetime access · Certificate" 12px. Right: the same button (min-height 48). Enrolled bar: "✓ Enrolled" 15px/800 `success-text` + "35% complete", button "Go to course".
- Staff state ("Staff accounts cannot enrol…") unchanged.

## 3. Guest enrol modal (mockup 2a desktop, 2b mobile)

Same component, keep the split layout. Changes:
- Every redirect (`Continue with Google`, `Create free account`, `Sign in`): for **paid** courses `?redirect=/checkout/{slug}`; free courses keep `/courses/{slug}`.
- Copy for paid courses: paragraph → "Create a free account or sign in. You'll go straight to checkout to complete your purchase." Chips → "Review before you pay", "Lifetime access", "Certificate on completion".
- Course card in the modal shows struck compare-at before the price (`$199` faint, `$149` bold).
- **Mobile < 640px:** render as a bottom sheet (radius 28 top, drag handle 40×5 `border-strong`), course row on `tint-strong` (64×52 thumb, category, title, price), then heading 26px, Google, divider, two buttons stacked (min-height 48).
- Confirm login, register **and** Google callback all honour `redirect`, and only accept relative paths starting with `/` (no open redirects).

## 4. Checkout review — `/checkout/[courseSlug]` (mockup 3a desktop, 3b/3c mobile, file `PFCheckout.dc.html`)

New route `app/checkout/[courseSlug]/page.tsx` + `app/checkout/layout.tsx`. **Not** inside `(public)` — it must not get the public Navbar/Footer.

**Guards (server or on mount):** guest → `/login?redirect=/checkout/{slug}` · course free/unpublished → `/courses/{slug}` · already enrolled → `/learner/courses/{id}/learn` · staff → `/courses/{slug}`.

**Layout:** page bg `off`. Header: white, 1px `border` bottom, max-width 1120, padding 10/28 (16 on mobile). Left: horizontal logo 38px (links `/`). Right: "← Back to course" outline-light button (1.5px `border-strong`, radius 12, min-height 44, 14px/700) → `/courses/{slug}`. Nothing else.

**Test-mode banner** (only when `config.testMode`): centred, 18px below header. Pill: `butter` bg, 1px `#F5DDA6` border, radius 18, padding 6/16/6/6, 13px text `#5C4210`. Inner tag "TEST MODE" (sun bg, `#3D2C08`, 11px/800, tracking .08em, radius 999). Copy: "Demo mode — no real payment will be taken. Use test card **4242 4242 4242 4242**." (card number bold, nowrap, tabular-nums). Wraps on mobile.

**Title:** "Review your order" 800, `clamp(28px, 4vw, 38px)`, tracking -0.03em. Sub: "Check the details below, then continue to secure payment." 15px `muted`.

**Two columns** (gap 24, `align-items: flex-start`): left `flex 1.35 1 440px`, right `flex 1 1 340px`; stacks below ~800px with the course card first. Both cards: white, 1px `#E4EAF2`, radius 24, shadow `0 20px 50px -34px rgba(20,35,70,.35)`.

Left — **course summary**
- Thumbnail 16:7 full-bleed at the top of the card; bottom-left pills: category (accent bg, white, 11px/800 uppercase) + level (white, 12px/700).
- Title 22–26px/800, short description 15px `muted`.
- Meta strip: 3 cells in a grid (`repeat(auto-fit, minmax(150px,1fr))`, 2px gaps on `#EEF2F8`, radius 16, cells `off`): Instructor (34px avatar + name — **omit the cell if no instructor**), Level, Content ("4 modules · 12 lessons"). Labels 12px `subtle`, values 14px/700.
- "What's included" 16px/800 + two-column list (auto-fit min 220px), each item a 22px mint circle with ✓ (`success-text`) + 14px `body`. Source: course "what's included" field.

Right — **order summary** (sticky `top: 20px` on desktop only)
- "Order summary" 20px/800.
- Rows 15px `body`: "Original price" … `$199.00`; "Discount [25% OFF]" … `−$50.00` (`success-text`, 700). Hide the discount row when no compare-at.
- 1.5px dashed `border-strong` divider.
- "Total" 16px/800 + "One-time payment · USD" 12px `subtle` … `$149.00` 32px/800 tabular-nums.
- "ENROLLING AS" box (`off`, radius 16): 38px Avatar + name 15px/700 + email 13px `muted` (ellipsis) + "Not you?" link → logs out and goes to `/login?redirect=/checkout/{slug}`. Read-only.
- Terms checkbox (24px, radius 7; checked = accent + white ✓; whole row clickable, min-height 44): "I agree to the [Terms of Service] and [Refund Policy], and understand I'll get immediate access to the course." Links → `/terms` (refund section anchor), open in new tab. **Unchecked by default.**
- Primary button, full width, min-height 54, 16px/700, radius 12: **Continue to secure payment**.
- Lock line: lucide `Lock` 16px `body` + "Payments are processed securely by Stripe. We never see or store your card details." 13px `muted`. No Stripe logo.

**Button states**
| State | Look | Copy |
|---|---|---|
| Terms unchecked (3b) | disabled, bg `#B7CBEE` | + 13px helper "Please accept the terms to continue." |
| Ready (3a) | accent, blue glow; hover `accent-hover` | |
| Redirecting (3c) | `accent-hover` bg, `aria-busy`, spinner (18px white ring, 0.8s linear) | "Redirecting to secure payment…" + helper "Please don't close or refresh this tab." Checkbox locked. |
| Error | back to Ready + toast with API `error` (e.g. "Something went wrong starting checkout. Please try again.") | `ALREADY_ENROLLED` → redirect to the course player |

On click: `POST /api/payments/checkout-session` → `window.location.assign(url)`. Re-enable if the user returns via the back button (`pageshow` with `persisted`).

## 5. Success — `/checkout/success?session_id=…` (mockup 4a–4d, file `PFSuccess.dc.html`)

Same checkout layout, header has **logo only**. Background gradient `#FFF → #EEF4FC`. Content column max-width 600, centred.

**Pending (4a/4b)** — shown first while the webhook confirms the enrolment.
- 56px spinner ring (5px `tint-strong`, accent top, 0.9s).
- "Confirming your payment…" 800 `clamp(26px,3.8vw,34px)`; "This usually takes a few seconds. Please keep this page open." 16px `muted`.
- White card with a 3-step list (28px circles): ✓ "Payment submitted" (success fill) · • "Confirming your enrolment" (tint, accent, active) · "Preparing your course" (outlined, `faint` text). Below a divider: course thumb + title + skeleton bars.
- Footnote 13px `subtle`: "Taking longer than usual? Your course will appear in your dashboard as soon as it's confirmed, and we'll email your receipt."
- Poll `GET /api/payments/session/:id` every 1.5s. After 30s stop polling and add a "Go to dashboard" outline button under the footnote. `expired` → redirect to `/checkout/cancelled?course=…`. Missing/foreign `session_id` → `/learner/dashboard`.

**Confirmed (4c/4d)**
- Celebration: 92px mint circle with a 62px `success` circle + white check, pop-in once (`scale .6 → 1.06 → 1`, 500ms, `cubic-bezier(.3,1.4,.5,1)`). Six small static confetti shapes around it (sun, tint-mid, lavender, mint, star colours; 6–12px). No falling confetti, no sound. Respect `prefers-reduced-motion` (no pop).
- Eyebrow "PAYMENT SUCCESSFUL" 12px/800 tracking .12em `success-text`; H1 "You're enrolled!"; "Welcome to {courseTitle}, {firstName}. Your course is ready whenever you are."
- Receipt card (white, radius 24, 8px padding): course row on `tint-strong` (76×58 thumb, category eyebrow, title 16px/800, "Lifetime access · N lessons"); then key/value rows 14px (`subtle` key, 700 value, 1px `#EEF2F8` dividers): Amount paid `$149.00 USD` · Date `8 October 2026` (en-GB long) · Order reference `ALL-7Q4K-2918` · Receipt sent to `{email}`.
- Buttons side by side (stack < 440px), min-height 54: **Start learning →** (primary) → `/learner/courses/{courseId}/learn` (opens first lesson) · **Go to dashboard** (outline ink) → `/learner/dashboard`.
- 13px `subtle` line: "Up next: Lesson 1 · {title} ({n} min)".

## 6. Cancelled — `/checkout/cancelled?course=[slug]` (mockup 5a/5b, file `PFCancelled.dc.html`)

Calm, not an error page — no red, no warning icons.
- Header logo only. Content max-width 560, centred.
- 84px `tint` circle with lucide `RotateCcw` (accent).
- "Your payment wasn't completed" + "You haven't been charged. Your course is still here whenever you're ready."
- Course row card (thumb, category, title, instructor · lessons, price + struck compare-at).
- **Try again** (primary) → `/checkout/{slug}` · **Back to course** (outline) → `/courses/{slug}`.
- "Having trouble paying? [Contact support] and we'll help you enrol." → `/contact`.
- If `course` param is missing/invalid: hide the course row, buttons become "Browse courses" → `/catalog`.

## 7. Learner profile — Purchase history tab + receipt modal (mockup 6a/6b, file `PFReceipt.dc.html`)

File: `app/learner/profile/page.tsx` (existing "Purchase history" tab). Data: `GET /api/payments/me` (only `COMPLETED` and `REFUNDED` transactions, newest first).

- Header row: "Purchase history" 22px/800 + "N orders" 13px `subtle`.
- Table (DataTable style): columns `COURSE (minmax 240, 1fr) | DATE 120 | AMOUNT 100 | STATUS 110 | action 130`. Course cell: 64×48 thumb (radius 10, pastel fallback bg) + title 15px/700 + order ref 12px `faint`. Date `8 Oct 2026`. Amount `$149.00` 700 tabular. Status: StatusPill **Paid** (mint/`success-text`) or **Refunded** (`#EEF2F8`/`muted`). Action: "View receipt" outline-light button (min-height 40).
- **Mobile:** rows become cards (per the responsive rules): thumb + title + ref, then date · amount · pill on one line, full-width "View receipt" (min-height 48).
- Empty state: "No purchases yet" + "Browse courses" button.

**Receipt modal** (max-width 520, radius 28, backdrop `rgba(22,27,38,.55)` + 3px blur; mobile = full-height sheet). Esc / backdrop / ✕ (44px) close; focus trap like the guest modal.
- Logo 32px + close. "Receipt" 26px/800 + status pill. "Order {ref} · {date}" 14px `subtle`.
- Refunded only: `header` bg note "Refunded in full on {date}. It can take 5–10 working days to reach your account."
- Two columns: BILLED TO (name, email) · PAYMENT METHOD ("Card ending 4242" — capitalised brand optional, "Processed by Stripe"). Hide the card line if `cardLast4` is null.
- Line-item box (1px `#E4EAF2`, radius 18): thumb + title + "Lifetime access · {category}" + original price; Discount row (hide when 0); "Total paid" / "Total refunded" 15px/800 + amount 22px/800.
- **Download PDF** (primary) → `receipt.pdf` · **Email me a copy** (outline) → `POST …/email-receipt`, toast "Receipt sent to {email}".
- "Questions about this order? [Contact support]".

## 8. Admin / finance touch points
- Finance Transactions table: add **Order ref** column and include `orderRef` in search (`finance.service.ts` L124 already searches PI id).
- Admin Enrolments: purchased enrolments show the Paid pill; refunded show Refunded.

## 9. Stripe Dashboard settings (not code — do once, note in README)
Branding → logo `altitude-horizontal.png`, icon from the vertical logo, brand colour `#2F6FDB`, accent `#161B26`, font Plus Jakarta Sans if offered. Public business name "Altitude Learning Lab". Add the terms URL. Enable email receipts **off** (we send our own).

---

## Acceptance checklist
- [ ] Guest on a paid course → Enrol now → modal → sign up / sign in / Google → lands on `/checkout/{slug}` (not the course page).
- [ ] Logged-in learner → Enrol now → checkout review. Already enrolled → Go to course. Free course unchanged.
- [ ] Checkout: button disabled until terms ticked; redirecting state shows; Back to course works; test banner only with `sk_test_` key.
- [ ] Card `4242 4242 4242 4242` → success page shows pending, then confirmed within a few seconds; enrolment exists; Start learning opens lesson 1.
- [ ] Reloading the success page or a replayed webhook never creates a second enrolment/transaction (`stripe events resend`).
- [ ] Cancelling on Stripe → `/checkout/cancelled` → Try again reuses or recreates a session.
- [ ] Card `4000 0000 0000 0002` (declined) stays on Stripe with its error; nothing created as COMPLETED.
- [ ] Refund in Stripe Dashboard → history shows Refunded, receipt shows refund note, course access removed.
- [ ] Purchase history + receipt modal on desktop and 375px mobile; PDF downloads; email copy sends.
- [ ] All copy UK English; prices via `formatPrice()`; no Stripe logo anywhere; no card fields in our UI.
- [ ] lint + typecheck + build pass for frontend and backend.
