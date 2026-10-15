# Phase 12 — Certificate redesign

**Mockups:**
- `mockups/Altitude Certificate.dc.html`: the **Turn 2** section is the spec (2a PDF, 2b thumbnail, 2c share image). Turn 1 is history.
- `mockups/CertThumb.dc.html`: the thumbnail component used inside the main mockup.

**Direction:** Modern, brand-led (1b refined).

**Replaces** the current pdfkit layout in `backend/src/services/certificate.service.ts`. The certificate is now rendered from an HTML/CSS template to PDF with headless Chromium (Playwright is already in the frontend; add `playwright-core` + Chromium to the backend, or use Puppeteer). Same pipeline renders the thumbnail and share PNGs.

---

## 1. Outputs

| Output | Size | Format | Where it's used |
|---|---|---|---|
| Certificate | A4 landscape, 297 × 210 mm (1123 × 794 CSS px) | PDF, vector text, fonts embedded | Learner download, email attachment/link |
| Revoked copy | Same as certificate | PDF | **Admin download only**, for revoked certificates |
| Thumbnail | 480 × 339 px (A4 ratio) | PNG, rendered @2× = 960 × 678 | Learner › Certificates card, public verify page, admin preview |
| Share image | 1200 × 630 px | PNG @1× (LinkedIn/OG spec) | `og:image` + `twitter:image` on `/certificates/verify/[number]` |

- Render each output once when the certificate is issued and store it. Re-render when the name, course title or revoked state changes.
- The revoked PDF is generated on demand, never stored as the learner's file.

## 2. Print setup
- `@page { size: A4 landscape; margin: 0; }`. The design fills the sheet edge to edge, including the pastel panel bleed.
- `page.pdf({ format: 'A4', landscape: true, printBackground: true, preferCSSPageSize: true })`.
- **Safe area:** 12 mm (45 px) from every edge. All text, QR and signature sit inside it. Only the pastel panel and its ring motif bleed to the edge. Turn on **Show safe area** in the mockup to see it.
- **300 dpi:**
  - Text and shapes are vector.
  - Raster assets must be at least 300 dpi at their printed size:
    - logo: vertical PNG ≥ 600 px tall, or SVG preferred
    - signature: PNG ≥ 750 × 150 px, transparent
  - Generate the QR as **SVG**, not a bitmap.
- Add `-webkit-print-color-adjust: exact; print-color-adjust: exact` on the root.

## 3. Fonts (all SIL OFL, embeddable)
- **Plus Jakarta Sans** 600 / 700 / 800: everything. Self-host the woff2 files in the renderer; don't rely on the Google CDN at render time.
- **Signature:** use the signatory's real signature image. The mockup's script font (Mrs Saint Delafield) is a placeholder only.
- Fallback stack: `'Plus Jakarta Sans', 'Helvetica Neue', Arial, sans-serif`.
- Wait for `document.fonts.ready` before printing.

## 4. Colours
| Token | Hex | Use | B&W print result |
|---|---|---|---|
| Ink | `#161B26` | Name, course, values | Black |
| Ink navy | `#1E2A44` | Signature | Near black |
| Accent | `#2F6FDB` | Eyebrow, accent bar | Mid grey |
| Muted | `#626B7A` | "Awarded to", details | Grey, still legible |
| Label | `#838B99` | Small caps labels | Light grey (11px+, 800 weight) |
| Panel | `#DCEAFB` | Left panel | Very light grey, reads as a tint |
| Ring | `#C9DCF7` | Panel ring motif | Slightly darker tint |
| Rule | `#E4EAF2` | Footer divider | Hairline grey |
| Revoked | `#C23B3B` | Revoked banner + watermark | Dark grey band, outlined watermark |

- No information relies on colour alone, so the B&W print keeps every element distinguishable (see the B&W variant in 2a).
- The QR is always black on a white tile.

## 5. Layout: certificate (1123 × 794 px)

**Left panel:** 320 px wide, full height, `#DCEAFB`. Padding 56 / 44 / 52 / 52.
- Ring motif: a 300 px circle with a 44 px `#C9DCF7` border, offset right −90 px, top 250 px, clipped.
- Vertical logo, 96 px tall, top-left.
- At the bottom:
  - White tile, radius 16, padding 16, holding the **QR at 112 × 112 px** (≈ 30 mm printed; scans from 1 m). Error correction M, no quiet zone inside the tile (the tile is the quiet zone).
  - "VERIFY THIS CERTIFICATE": 11 px, 800, tracking .14em, `#1E4F9E`.
  - Certificate number: 16 px, 800, tabular figures.
  - Verify URL: 12 px, `#394152`, breaks anywhere.

**Right panel:** flex 1, padding 68 / 72 / 52 / 68, column.
1. **Eyebrow:** "CERTIFICATE OF COMPLETION", 18 px, 800, tracking .22em, accent. No pill, no leading rule.
2. **Centre block,** vertically centred in the remaining space:
   - "Awarded to": 18 px, 600, muted.
   - **Name:** 800, line-height 1.02, tracking −0.035em, `text-wrap: balance`. Size per §7.
   - Accent bar: 72 × 6 px, radius 3, 24 px top margin.
   - "for successfully completing": 18 px, 600, muted, 22 px top margin.
   - **Course title:** 700, line-height 1.18, tracking −0.02em, max 2 lines. Size per §7.
3. **Footer row:** top border 1.5 px `#E4EAF2`, padding-top 22, gap 56, aligned to the bottom.
   - "COMPLETED ON" (11 px label) + date (20 px, 800).
   - Signature block, 250 px wide: signature image 44 px tall, name (14 px, 800), title (12 px, muted).
   - Right-aligned: "Issued by" / **Altitude Learning Lab**. This is the organisation footer.

## 6. Dynamic fields
| Field | Source | Example | Notes |
|---|---|---|---|
| `fullName` | `user.firstName + ' ' + user.lastName`, snapshotted on the certificate at issue | Sarah Mitchell | Store `recipientName` on `Certificate` so later profile edits don't silently change issued PDFs. An admin "Regenerate" re-snapshots it. |
| `courseTitle` | `course.title` snapshot | Advanced Leadership | Store `courseTitleSnapshot`. |
| `completedAt` | `certificate.issuedAt` | 24 September 2026 | en-GB, `d MMMM yyyy` on the PDF; `d MMM yyyy` on the thumbnail. Europe/London. |
| `certificateNumber` | existing | ALL-2026-004817 | |
| `verifyUrl` | `${APP_URL}/certificates/verify/${number}` | | Printed without `https://`; the QR encodes the full URL. |
| `signatoryName` | env/config `CERT_SIGNATORY_NAME` | Dr Eleanor Hart | Placeholder. |
| `signatoryTitle` | `CERT_SIGNATORY_TITLE` | Head of Learning, Altitude Learning Lab | Placeholder. |
| `signatureImageUrl` | `CERT_SIGNATURE_PATH` | `assets/certificate/signature.png` | Transparent PNG/SVG. |
| `revokedAt` | `certificate.revokedAt` (phase 10) | 18 Sep 2026 | Revoked copy only. |

## 7. Edge-case rules
**Name** (character count after trim, collapsing double spaces):

| Characters | PDF | Thumbnail | Share image |
|---|---|---|---|
| ≤ 16 | 80 px | 30 px | 76 px |
| 17–24 | 66 px | 26 px | 60 px |
| 25–34 | 54 px | 21 px | 60 px (≤ 28) / 48 px |
| ≥ 35 | 46 px, up to 2 lines | 18 px, 2 lines | 48 px, 2 lines |

- Names wrap on spaces only (`text-wrap: balance`, no hyphenation). If a single word still overflows, step down one more size.
- Never truncate a name on the PDF. The thumbnail and share image clamp at 2 lines as a last resort.
- Short names (e.g. "Bo Li") keep the 80 px cap. Don't scale up beyond it; the layout stays left-aligned and still looks balanced.
- Accented and non-Latin characters must render. Plus Jakarta Sans covers Latin Extended; add Noto Sans as a fallback for other scripts.

**Course title:** ≤ 40 characters → 34 px; otherwise 28 px, max 2 lines (`-webkit-line-clamp: 2`). Course titles are capped at 90 characters in the course form.

**No course details line.** Category, level and module count are not printed on the certificate.

## 8. Revoked copy (admin only)
- Same layout, with two additions:
  1. A full-width banner at the top, 40 px tall, `#C23B3B`, white 13 px / 800 / tracking .12em: "REVOKED {d MMM yyyy} · NO LONGER VALID · ADMIN COPY, NOT FOR DISTRIBUTION".
  2. A diagonal watermark "REVOKED": 220 px, 800, rotated −24°, centred, fill `rgba(194,59,59,.10)` and 4 px stroke `rgba(194,59,59,.55)`. It sits over the content; the name stays readable underneath.
- Served only from `GET /api/admin/certificates/:id/pdf` to Admin users. The learner and public routes return 404/410 for revoked certificates.
- Never cache it publicly.

## 9. Thumbnail (480 × 339)
A simplified version of the PDF, built for small sizes:
- **Panel:** 137 px wide. Vertical logo 44 px, ring motif, and the certificate number at the bottom (8 px label, 10 px value). **No QR.**
- **Right side:**
  - Eyebrow 11 px.
  - "Awarded to" 10 px.
  - Name per §7.
  - Accent bar 30 × 3.
  - Course 15 / 13 px, 2 lines.
  - Footer: date and signature. No signatory name or title.
- Shown on:
  - Learner › Certificates card: 328 px wide inside a `#F3F7FC` well, plus the title, the date · number, **Download PDF** and **Share** buttons (40 px).
  - Public verify page: 480 px, next to the status pill and details.
- Alt text: "Certificate of completion for {fullName}, {courseTitle}".

## 10. Share image (1200 × 630)
- **Left (flex 1, padding 60 / 56 / 56 / 72):**
  - Horizontal logo, 48 px.
  - Eyebrow 19 px, no leading rule.
  - Name per §7.
  - "completed" 24 px muted.
  - Course 34 / 28 px, 2 lines.
  - Footer: green check + "Verified at altitudelearninglab.com", 20 px.
- **Right:** 430 px `#DCEAFB` panel with the ring motif and the thumbnail at 70%, rotated −3°, with a soft shadow.
- No QR, number or date. Keep the important content inside the central 1104 × 580 so LinkedIn's crop doesn't clip it.
- **Meta tags on the verify page:**
  - `og:title`: "{fullName} completed {courseTitle}"
  - `og:description`: "Verified certificate from Altitude Learning Lab"
  - `og:image`: absolute PNG URL
  - `og:image:width` 1200, `og:image:height` 630
  - `twitter:card`: `summary_large_image`
- Revoked certificates: the verify page shows no `og:image` and uses `og:title` "Certificate revoked".

## 11. Backend notes
- `backend/src/certificates/template.html` + `render.ts`: a single template, parameterised by `variant` (`pdf | revoked | thumb | share`). Keep it as plain HTML with inline styles and no framework so it renders the same in Chromium every time.
- Fields to add on `Certificate`: `recipientName`, `courseTitleSnapshot`, `thumbnailUrl`, `shareImageUrl`. `fileUrl` stays the PDF.
- Render jobs run off the request path (queue or `setImmediate`). Issue and complete flows return before rendering finishes, and the UI shows the existing thumbnail placeholder until `thumbnailUrl` exists.
- Backfill script: re-render every existing certificate (PDF, thumbnail, share image) with the new template.
- QR: use the `qrcode` npm package with `toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 0 })`.
- Escape all dynamic text.

## 12. Acceptance checklist
- [ ] The PDF is A4 landscape, a single page, fonts embedded (check with `pdffonts`), and text is selectable.
- [ ] Printed at 100% in colour and in greyscale, everything is legible, and the QR scans from the printout and opens the verify page.
- [ ] Nothing sits outside the 12 mm safe area except the panel bleed.
- [ ] The default, 48-character name, 2-line course title and "Bo Li" all match the mockup with no overflow.
- [ ] The revoked PDF is only downloadable by Admins. Learner and public routes refuse it.
- [ ] The thumbnail appears on Learner › Certificates and the verify page. The share image appears in the LinkedIn Post Inspector preview.
- [ ] Existing certificates are backfilled.
- [ ] lint, typecheck and build pass.
