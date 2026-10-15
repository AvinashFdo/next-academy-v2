# Phase 11 — Transactional emails

**Mockup:** `mockups/Altitude Emails.dc.html`. Pick a template in the left rail. The toolbar switches Light / Dark, HTML / Plain text, Desktop 600 / Mobile 375, and **Show merge fields** (swaps sample data for `{{field}}` tokens). **Download .html + .txt** saves the production-ready HTML (absolute asset URLs) and the plain-text version for the template and variant you're viewing. The mockup is the source of truth for markup. Port its `R` (HTML blocks) and `TX` (plain-text blocks) renderers as-is.

Transactional only: no unsubscribe link, no tracking pixels, no marketing content.

---

## 1. Email-safe rules (non-negotiable)
- Max width **600px**, single column, `role="presentation"` tables for all layout. Mobile breakpoint is 620px: card padding goes from 44 to 24px, H1 from 28 to 24px, and button pairs stack.
- **Inline styles on every element.** The only `<style>` block is in `<head>` and holds just the dark-mode and mobile media queries and client resets. Clients that strip it still get a complete light-mode email.
- **No web fonts.** Font stack: `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`.
- No background images, no SVG, no CSS grid or flex. Images are `<img>` with width/height attributes, `alt`, and `display:block`.
- **Bulletproof button:** a VML `v:roundrect` inside `<!--[if mso]>` for Outlook desktop, plus an `<a>` with `display:inline-block`, `line-height:48px` and `padding:0 28px` for everything else. Height is 48px, radius 10px.
  - Primary: `#2F6FDB` background, white text.
  - Secondary: white background, 1.5px `#161B26` border, ink text.
  - There's one primary per email. A secondary only appears next to a primary (certificate emails).
- Every button URL is also shown as text: either a "Button not working?" fallback (password reset, invite) or a visible link.
- `<html lang="en-GB">`. Meta tags: `color-scheme: light dark`, `supported-color-schemes`, `x-apple-disable-message-reformatting`.
- Preheader is a hidden `<div>` right after `<body>`, padded with `&#8199;&#65279;&#847;` ×40 so the body text doesn't leak into the inbox preview. Aim for 40–110 characters.
- Plain-text part is **always** sent (`text` in nodemailer). It's generated from the same blocks: headings underlined with `=` / `-`, buttons as `Label:\nURL`, and key/value rows aligned.

## 2. Light and dark mode
Light is the inline default. Dark mode uses `@media (prefers-color-scheme: dark)` for Apple Mail, iOS Mail and Outlook for Mac, and is duplicated under `[data-ogsc]` for Outlook.com. Gmail apps auto-invert, and the palette was chosen to survive that.

| Class | Light | Dark |
|---|---|---|
| `e-page` | `#F3F7FC` | `#0F131B` |
| `e-card` | `#FFFFFF`, border `#E4EAF2` | `#161B26`, border `#2A3140` |
| `e-ink` (headings, values) | `#161B26` | `#F3F5F9` |
| `e-body` (paragraphs) | `#394152` | `#C9CFD9` |
| `e-muted` (labels, small print, footer) | `#626B7A` | `#A0A8B6` |
| `e-off` (key/value panel, quote) | `#F7F9FC` | `#1D2330` |
| `e-link` | `#2F6FDB` | `#8DB6F7` |
| `e-info` / `e-ok` / `e-warn` / `e-bad` / `e-lil` / `e-but` | `#EAF2FC/#1E4F9E` · `#DDF1E6/#1F5A3B` · `#FFF4DF/#5C3D00` · `#FDECEC/#8F2626` · `#E9E4FB/#4B3AA8` · `#FFF1D6/#5C3D00` | `#16263F/#BFD7F7` · `#13301F/#A8DDBF` · `#3A2C10/#F5D9A8` · `#3A1818/#F7C6C6` · `#241E40/#CFC6F5` · `#33290F/#F5D9A8` |

**Logo:** `altitude-horizontal.png` (class `e-lt`) is shown in light mode. `altitude-horizontal-white.png` (class `e-dk`, hidden inline, `mso-hide:all`) is swapped in by the dark media query. Both are 170px wide. Host both at `https://altitudelearninglab.com/email/` (or the CDN) and never reference relative paths.

## 3. Shared layout
1. Hidden preheader.
2. Header: logo, 44px side padding, 20px below.
3. Content card: white, 1px border, radius 16px, padding 40 / 44.
4. Footer (13px muted), three lines:
   - "Need help? Email {supportEmail} or reply to this email."
   - The template's **why** line.
   - "© 2026 Altitude Learning Lab" (use the current year).
   - If legal requires a registered address, add it as a 4th line. Don't invent one.

**Content blocks** (all in the mockup's "Shared layout" entry):
- `eyebrow`: pill, 12px/700, tracking .08em
- `h1`: 28/800
- `h2`: 18/700
- `p`: 16/1.6
- `small`: 14 muted
- `btn`, `btns` (primary + secondary)
- `link`: 15/700 underlined
- `note` (tone): radius 12, 16px padding
- `quote`: off-white panel
- `kv`: key/value rows; a `total` row is 15/700 vs 18/800 with a 2px top rule
- `course`: 72×54 image + title + meta
- `cert`: butter panel
- `fallback`

Copy rules: UK English. Amounts via `formatPrice()`. Dates `d MMM yyyy`; times `d MMM yyyy, HH:mm` with BST/GMT (Europe/London).

**Headers:**
- From: `Altitude Learning Lab <hello@altitudelearninglab.com>` (env `EMAIL_FROM`). Finance alerts use `Altitude alerts <alerts@altitudelearninglab.com>` (env `EMAIL_FROM_ALERTS`).
- Reply-To: `support@altitudelearninglab.com` (env `SUPPORT_EMAIL`), always set.

---

## 4. Templates
Common fields on every template: `firstName` (fall back to "there"), `email`, `supportEmail`.

### 4.1 Password reset · `password-reset`
- **Trigger:** `POST /api/auth/forgot-password`. Email/password accounts only. For unknown or Google-only emails, send nothing but still return 200.
- **Subject:** Reset your Altitude Learning Lab password
- **Preheader:** This link works for 30 minutes. Didn't ask? You can ignore this email.
- **Body:**
  - H1 "Reset your password"
  - "Hi {firstName}, we got a request to reset the password for **{email}**…"
  - **Reset password** button
  - Small: "expires in 30 minutes and can only be used once"
  - Info note "Didn't ask for this? You can ignore this email…"
  - Fallback link
- **Fields:** `resetUrl` (single-use token, store the hash, 30-minute expiry), `expiresInMinutes`.
- **Why:** …someone asked to reset the password for the account linked to {email}.

### 4.2 Staff invite · `staff-invite`
- **Trigger:** `POST /api/users/staff`, and "Resend invite".
- **Subject:** {inviterName} invited you to Altitude Learning Lab
- **Preheader:** Join as {roleLabel}. Your invite link works for 7 days.
- **Body:**
  - Eyebrow STAFF INVITE
  - H1 "You've been invited to the team"
  - Intro naming the inviter and role
  - Key/value rows: Role, Access, Invited by, Your sign-in
  - Quote "Note from {inviterName}" (hidden when `inviteNote` is empty)
  - **Accept invite** button
  - Expiry line
  - Fallback link
- **Fields:**
  - `inviterName`
  - `roleLabel`: Admin | Finance
  - `roleDescription`, fixed per role:
    - Admin: "Full access: courses, learners, certificates, finance and settings."
    - Finance: "Finance overview and transactions. Read-only."
  - `inviteNote` (optional)
  - `acceptUrl` (7-day token)
  - `expiresAt`

### 4.3 Password changed · `password-changed`
- **Trigger:** after a successful reset or an in-app password change. Always sent.
- **Subject:** Your Altitude Learning Lab password was changed
- **Preheader:** If this was you, there's nothing else to do. If not, reset it now.
- **Body:**
  - Eyebrow SECURITY NOTICE
  - H1
  - Key/value rows: When, Device (hide the row if unknown)
  - "If this was you…"
  - Danger note "Wasn't you? Reset your password straight away, then email {supportEmail}…"
  - **Reset password** → `/forgot-password`
- **Fields:** `changedAt`, `device` (parsed from user agent), `resetUrl`.

### 4.4 Purchase receipt + enrolment · `purchase-receipt`
Replaces phase 9 §1.6.
- **Trigger:** `checkout.session.completed` (after the enrolment is created), and `POST /api/payments/me/:id/email-receipt`. Idempotent per transaction for the webhook path.
- **Subject:** Your receipt for {courseTitle}
- **Preheader:** You're enrolled. {amountPaid} paid · order {orderRef}.
- **Body:**
  - Eyebrow PAYMENT RECEIVED
  - H1 "You're enrolled!"
  - Course block
  - **Start learning** button
  - H2 Receipt
  - Key/value rows: Order reference, Date, Paid with "{cardBrand} ending {cardLast4}", [Price, Discount ({discountLabel})], **Total paid**
  - Link **Download receipt (PDF)**
  - "Payment processed securely by Stripe…"
- **Variants:**
  - With discount: shows the Price and Discount rows.
  - No discount: hides both when `discountAmount = 0`.
  - If `cardLast4` is null, the row reads "Card".
- **Fields:** `courseTitle`, `courseMeta`, `courseImageUrl`, `learnUrl`, `orderRef`, `paidAt`, `originalAmount`, `discountAmount`, `discountLabel`, `amountPaid`, `cardBrand`, `cardLast4`, `receiptPdfUrl`.

### 4.5 Enrolment confirmation · `enrolment-confirmation`
- **Trigger:** free enrolment (`POST /api/enrollments`), or complimentary (`POST /api/enrollments/admin`, phase 10). No payment details.
- **Subject:** You're enrolled in {courseTitle}
- **Preheader:**
  - Free: It's free and ready whenever you are.
  - Complimentary: You've been given complimentary access. There's nothing to pay.
- **Body:**
  - Eyebrow: FREE COURSE (info) or COMPLIMENTARY ACCESS (lilac)
  - H1 "Welcome to {courseTitle}"
  - Variant intro
  - Course block
  - **Start learning** button
  - "You'll find it any time in My learning."
- **Why:** differs per variant (self-enrolled vs enrolled by the team).
- **Fields:** `courseTitle`, `courseMeta`, `courseImageUrl`, `learnUrl`, `source` (free | complimentary).

### 4.6 Refund confirmation · `refund-confirmation`
- **Trigger:** the refund sync, once per Stripe refund, the first time its ledger row is SUCCEEDED (not while PENDING). **Full** if this refund brought the total refunded to the amount paid and the payment is the one that gave the learner access, otherwise **partial**. **Duplicate** whenever the refunded transaction was flagged `DUPLICATE_PAYMENT` (full or partial).
- **Subject:**
  - Full: Your refund for {courseTitle}
  - Partial: Partial refund for {courseTitle}
- **Preheader:**
  - Full: {refundAmount} is on its way back to your card. Your course access has ended.
  - Partial: {refundAmount} is on its way back to your card. You keep full access to the course.
- **Body:**
  - Key/value rows: Order reference, Original payment, Refunded, [You paid (partial only)], Refunded to, Refund date
  - Note:
    - Full: warn, "Your access has ended. Your progress is saved…"
    - Partial: success, "You keep full access…"
  - "5–10 working days" line
  - Button:
    - Full: **View receipt**
    - Partial: **Continue learning** + View receipt link
- **Fields:** `courseTitle`, `orderRef`, `refundedAt`, `originalAmount`, `refundAmount`, `remainingAmount`, `cardBrand`, `cardLast4`, `receiptUrl`, `learnUrl`.
- **Backend:** partial refunds keep the enrolment active. Only a full refund sets `paymentStatus: REFUNDED`.

**Duplicate variant (added after build review).**
- **Subject:** Refund for your duplicate payment – {courseTitle}
- **Preheader:** You were charged twice. {refundAmount} is on its way back to your card. Your access is unaffected.
- **Body:**
  - Eyebrow DUPLICATE PAYMENT REFUNDED (info)
  - H1 "We've refunded your duplicate payment"
  - "Hi {firstName}, you were charged twice for **{courseTitle}**. We've refunded the extra charge of **{refundAmount}**."
  - Key/value rows: Order reference (the duplicate order), Charge refunded, **Refunded**, Refunded to, Refund date
  - Success note "**Your access is unaffected.** You're still enrolled in {courseTitle}, with all your progress."
  - "5–10 working days" line
  - **Continue learning** + View receipt link
- Used for a full or a partial refund of the duplicate charge. The learner's access and certificate are never touched by it.

### 4.7 Certificate issued · `certificate-issued`
- **Trigger:** certificate created, either automatically on completion or by an admin issue (phase 10).
- **Subject:** You've earned your certificate for {courseTitle}
- **Preheader:** Congratulations on finishing the course. Certificate {certificateNumber} is ready to view and share.
- **Body:**
  - Butter certificate panel: CERTIFICATE OF COMPLETION, {fullName}, "has successfully completed", {courseTitle}, "Issued {issuedAt} · {certificateNumber}"
  - H1 "Congratulations, {firstName}!"
  - Line about the certificate
  - **View certificate** (primary) + **Add to LinkedIn** (secondary)
  - Verify link
- **Fields:** `fullName`, `courseTitle`, `certificateNumber`, `issuedAt`, `certificateUrl`, `linkedInUrl`, `verifyUrl`.
- **LinkedIn URL:** `https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME&name={courseTitle}&organizationName=Altitude%20Learning%20Lab&issueYear=&issueMonth=&certId={certificateNumber}&certUrl={verifyUrl}`, URL-encoded server-side. Text button only, no LinkedIn logo.

### 4.8 Certificate resend · `certificate-resend`
- **Trigger:** `POST /api/certificates/:id/resend` (existing route; replace its current HTML).
- **Subject:** Your certificate for {courseTitle}
- **Preheader:** Here's certificate {certificateNumber} again, with links to view and share it.
- **Body:**
  - Eyebrow YOUR CERTIFICATE
  - H1 "Here's your certificate"
  - Key/value rows: Certificate number, Awarded to, Issued
  - The same two buttons as 4.7
  - "The links are the same as before…" + verify link
- **Fields:** same as 4.7.
- Don't send for revoked certificates; the API returns 409.

### 4.9 Finance alert (internal) · `finance-alert`
- **To:** every active ADMIN and FINANCE user, one email each (no CC list). **From:** alerts address.
- **Trigger:**
  - Webhook sets `Transaction.reviewReason` (`AMOUNT_MISMATCH` | `DUPLICATE_PAYMENT`, phase 10).
  - `charge.refund.updated` with `status = failed`.
  - Send once per transaction and reason.
- **Subjects:**
  - `[Needs review] Amount mismatch · {orderRef}`
  - `[Needs review] Duplicate payment · {orderRef}`
  - `[Action needed] Refund failed · {orderRef}`
- **Preheaders:**
  - Stripe reports {amountPaid} paid, but the course price was {expectedAmount}.
  - {learnerName} paid twice for {courseTitle}. The duplicate needs a refund.
  - Stripe couldn't refund {refundAmount} to {learnerName}'s card.
- **Body:**
  - Eyebrow NEEDS REVIEW (warn) or REFUND FAILED (danger)
  - H1
  - Reason note (matches the phase 10 drawer banner copy)
  - Key/value rows:
    - All variants: Order reference, Learner (name · email), Course
    - Variant rows: Expected/Paid, Amount/Earlier order, or Refund amount/Stripe reason
    - All variants: Payment intent, Flagged at / Failed at
  - **Open in admin** → `/finance/transactions?order={orderRef}` (opens the drawer)
  - Footnote saying nothing changed automatically
- **Fields:** `orderRef`, `learnerName`, `learnerEmail`, `courseTitle`, `expectedAmount`, `amountPaid`, `relatedOrderRef`, `refundAmount`, `stripeFailureReason`, `stripePaymentIntentId`, `flaggedAt`, `adminUrl`.

### 4.10 Welcome · email sign-up · `welcome`
- **Trigger:** `POST /api/auth/register` succeeds.
  - Use the **With verification** variant when `EMAIL_VERIFICATION_ENABLED=true`. Don't send 4.12 as well at sign-up.
- **Subject:** Welcome to Altitude Learning Lab
- **Preheader:**
  - Standard: Your account is ready. Here's how to get started.
  - With verification: Confirm your email to finish setting up, then pick your first course.
- **Body:**
  - Eyebrow WELCOME
  - H1 "Welcome, {firstName}!"
  - Thank-you line
  - [With verification only] info note "One quick step first. Confirm {email}… The link works for 24 hours."
  - H2 "What you can do next"
  - Key/value rows: Browse, Learn, Earn
- **Buttons:**
  - Standard: **Browse courses** (primary), then "You can sign in any time with your email and password."
  - With verification: **Verify your email** (primary) + **Browse courses** (secondary), then a fallback link.
- **Fields:** `browseUrl`, `verifyUrl` and `verifyExpiresInHours` (verification variant only).
- **Why:** …you created an Altitude Learning Lab account with {email}.

### 4.11 Welcome · Google sign-up · `welcome-google`
- **Trigger:** first Google OAuth sign-in that creates a user.
  - No password or verification wording. Google has verified the address, so set `emailVerified = true`.
- **Subject:** Welcome to Altitude Learning Lab
- **Preheader:** Your account is ready. Sign in with Google any time to pick up where you left off.
- **Body:**
  - Same welcome as 4.10
  - Info note "You signed up with Google ({email}). Use Continue with Google whenever you sign in."
  - "What you can do next" rows
  - **Browse courses** button
- **Fields:** `browseUrl`.
- **Why:** …you created an account by signing in with Google as {email}.

### 4.12 Verify your email · `verify-email`
- **Trigger:**
  - `POST /api/auth/verify-email/resend`
  - After an email change, sent to the **new** address. 4.13 goes to the old one.
- **Subject:** Confirm your email address
- **Preheader:** This link works for 24 hours. Didn't create an account? You can ignore this email.
- **Body:**
  - H1 "Confirm your email address"
  - "Hi {firstName}, please confirm that **{email}** is your email address."
  - **Verify your email** button
  - "expires in 24 hours and can only be used once"
  - Info note "Didn't create an account? You can ignore this email…"
  - Fallback link
- **Fields:** `verifyUrl` (single-use, 24-hour expiry, a new link cancels older ones), `expiresInHours`.
- **Why:** …someone used {email} to create or update an account.

### 4.13 Email address changed · `email-changed`
- **To:** the **old** address only.
- **Trigger:** after `PATCH /api/users/me/email` or an admin edit succeeds.
- **Subject:** Your Altitude Learning Lab email was changed
- **Preheader:** Your sign-in email is now {newEmailMasked}. If this wasn't you, contact us straight away.
- **Body:**
  - Eyebrow SECURITY NOTICE
  - H1
  - Intro "We're letting you know at your old address."
  - Key/value rows: Old address, New address (masked), When, Changed by
  - "If this was you…"
  - Danger note "Wasn't you? Email {supportEmail} straight away, or reply…"
  - No button
- **Fields:**
  - `email`: the old address
  - `newEmailMasked`: first character + `***` + `@domain`, e.g. `s***@gmail.com`. Never send the full new address to the old inbox.
  - `changedAt`
  - `changedBy`: "You" or "The Altitude team"

### 4.14 Account deactivated · `account-deactivated`
- **Trigger:** `PATCH /api/users/:id/active` with `isActive = false` (phase 10).
  - Don't send on reactivation. Reactivation can reuse 4.10 Standard, or skip email; your call.
- **Subject:** Your Altitude Learning Lab account has been deactivated
- **Preheader:** You can't sign in for now. Your purchases and certificates are kept safe.
- **Body:**
  - H1 "Your account has been deactivated"
  - "Hi {firstName}, your account ({email}) was deactivated on {deactivatedAt}."
  - H2 "What this means"
  - Key/value rows:
    - Signing in: can't sign in or open courses
    - Purchases: kept on record, nothing refunded or deleted
    - Certificates: kept, verify links keep working
    - Progress: saved
  - Info note "Think this is a mistake? Email {supportEmail} or reply…"
  - **No button**, because they can't sign in.
- **Fields:** `deactivatedAt`.
- **Backend:** deactivating must not revoke certificates or touch transactions or enrolments. The verify page stays valid.

---

### 4.15 Google sign-in linked · `google-linked` (added after build review)
- **Trigger:** a Google sign-in links Google to an existing password account (same verified email). Sent once per user; not sent for new Google accounts (they get 4.11).
- **Subject:** Google sign-in was added to your Altitude Learning Lab account
- **Preheader:** If this was you, there's nothing else to do. If not, reset your password now.
- **Body:** eyebrow SECURITY NOTICE; H1 "Google sign-in was added"; intro naming the Google account; key/value rows When, Google account, Device (hidden if unknown); "If this was you…"; danger note "Wasn't you? Reset your password straight away…"; **Reset password** → `/forgot-password`.
- **Fields:** `googleEmail`, `linkedAt`, `device`, `resetUrl`.

## 5. Backend notes
- **Structure:** `backend/src/emails/`
  - `layout.ts`: shell, CSS, preheader, footer.
  - `blocks.ts`: the `R` and `TX` renderers from the mockup.
  - `templates/*.ts`: one per template, each exporting `{ subject, preheader, why, blocks }` from typed data.
  - `index.ts`: `renderEmail(name, data) → { subject, html, text }`.
  - Plain TS string templates are fine. No new dependency is required. If you prefer MJML or React Email, the output must match the mockup HTML.
- **Escape every dynamic value** (HTML-escape for the HTML part). Course titles and names are user-entered.
- **Extend `utils/email.ts`:**
  - `SendEmailOptions` gains `text` (required), `replyTo?`, `from?`.
  - Default `replyTo = SUPPORT_EMAIL`.
  - New env vars: `SUPPORT_EMAIL`, `EMAIL_FROM_ALERTS`, `APP_URL`, `EMAIL_ASSET_URL`.
- **Sending:**
  - Never block a request or webhook on SMTP. Send after commit, catch and log failures.
  - Webhook-triggered emails must be idempotent: store `emailSentAt` / an `EmailLog(type, entityId)` row and skip if one is already there.
- **Tokens:** reset tokens (30 min), verification tokens (24 h) and invite tokens (7 days) are random 32 bytes, stored as SHA-256, single use, and invalidated when a new one is issued.
- **Masking:** add a `maskEmail()` util (first character of the local part + `***` + `@domain`) and unit-test it with 1-character local parts.
- **New env:** `EMAIL_VERIFICATION_ENABLED` (default `false`) picks the welcome variant.
- **Assets:** upload `altitude-horizontal.png` and `altitude-horizontal-white.png` to `EMAIL_ASSET_URL`. Course images use the existing absolute course image URL with a 144×108 crop.
- **Preview route (dev only):** `GET /api/dev/emails/:name?variant=` renders sample data. Disabled when `NODE_ENV=production`.

## 6. Acceptance checklist
- [ ] All 14 templates (and their variants) render to match the mockup at 600px and 375px.
- [ ] Every send includes a plain-text part, and it reads cleanly with no HTML entities.
- [ ] Tested in Gmail (web, iOS, Android), Outlook (Windows desktop, Outlook.com, Mac), and Apple Mail (macOS, iOS), in light and dark. Buttons are clickable in Outlook desktop (VML), and the white logo shows in dark mode.
- [ ] No web fonts, no background images, no unsubscribe link. Reply-To is support.
- [ ] The reset link expires after 30 minutes and works once. The invite link expires after 7 days.
- [ ] The receipt hides the discount rows at 0 and handles a null card.
- [ ] Full vs partial refund is chosen correctly, and a partial refund keeps access.
- [ ] Google sign-ups get 4.11 and never get a verification email. The email-changed notice goes only to the old address, with the new one masked.
- [ ] The verification link expires after 24 hours, and resending cancels the old link.
- [ ] Finance alerts go to every active Admin and Finance user, once per event, and never to learners.
- [ ] Webhook retries don't send duplicate emails.
- [ ] lint, typecheck and build pass.
