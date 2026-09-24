# Phase 1 — Foundation (design system + shell)

**Goal:** new tokens and shared components in place so later phases only assemble pages. No page content rewrites yet.

## Do
1. Replace the brand `@theme` block in `frontend/src/app/globals.css` with the tokens in the design rules. Re-point shadcn variables (`--primary`, `--border`, `--ring`, `--radius` …) to them. Remove the dark-mode block (not used).
2. Restyle shadcn primitives in `components/ui/` to match the mockups: `button.tsx` (variants: primary, dark, outline, outline-light, ghost), `badge.tsx`, `input.tsx`, `textarea.tsx`, `select.tsx`, `tabs.tsx` (underline), `card.tsx`, `progress.tsx`, `dropdown-menu.tsx`, `avatar.tsx`.
3. Create shared components (see the design rules → Components):
   - `components/common/StatusPill.tsx`, `Chip.tsx`, `SegmentedControl.tsx`, `Toggle.tsx`, `ProgressBar.tsx`, `StatCard.tsx` (replace current `StatsCard.tsx`), `Avatar` helper with initials fallback
   - `components/common/ImageReel.tsx` (crossfade + Ken Burns, reduced-motion aware)
   - `components/common/SectionDivider.tsx` (angled clip-path wrapper)
   - `components/course/CourseCard.tsx` — rebuild to the new card
   - `components/admin/DataTable.tsx` — fill the stub
   - `lib/utils.ts` → `formatPrice()` (USD)
4. Rebuild `components/layout/Navbar.tsx` (public header): background `header` colour; `<Logo variant="horizontal" />`; "Explore courses ▾" button (menu content arrives in phase 4 — render nothing yet); search field; cart icon; logged-out: "Log in ↗" + dark "Sign up"; logged-in learner: "My learning" + avatar dropdown (My dashboard, My certificates, Profile & settings, Purchase history, Sign out).
5. Create `components/common/Logo.tsx` (see the design rules → Logo) and copy the logo files into `frontend/public/brand/`. Rename the product to **Altitude Learning Lab** across the app: `app/layout.tsx` metadata/title, all copy, email templates, README.
6. Rebuild `components/layout/Footer.tsx` to the mockup footer (vertical logo) (4 columns + newsletter field, `#EEF3F9` background). Remove "For business".

## Mockup reference
- `Altitude Learning Lab Redesign v2.dc.html` → header, course cards, footer (Home page)
- `NEXT Learner Pages.dc.html` → logged-in header + avatar menu (Dashboard page, click the avatar)

## Delete / stop using
- Hard-coded `#0D0F1F`, `bg-brand-navy`, `text-brand-blue` classes as you touch files (search and replace with new tokens)
- Old `components/common/StatsCard.tsx` once all usages move to `StatCard`

## Acceptance checklist
- [ ] `npm run build` passes for frontend; no type errors
- [ ] Header + footer match the mockup at 1440px, 1024px and 390px (nav items don't wrap; search truncates)
- [ ] Avatar dropdown works and routes correctly
- [ ] Existing pages still render (they'll look half-old until later phases — that's expected)
