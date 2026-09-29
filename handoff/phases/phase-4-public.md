# Phase 4 — Public pages

**Mockup:** `Altitude Learning Lab Redesign v2.dc.html` → Home, Courses, Course detail (switcher at the bottom). Open "Explore courses" in the header for the mega menu.

## Explore-courses mega menu (Navbar)
Full-width panel under the header, 3 columns: **Subjects** list from `GET /api/categories` (colour tile, name, chevron; hover selects) · selected category name, description, "View all {name}" button, sub-category rows · "Popular in {category}" — 3 course rows (thumb, title, level · duration · price) + "Browse all courses →". Closes on mouse-leave / Escape / route change. Mobile: accordion inside the sheet menu.

## Home (`app/(public)/page.tsx`)
Remove `StatsStrip.tsx`, the dark hero visual and dot grid. Build, top to bottom:
1. **Hero** — white → `#EAF2FC` gradient, floating tilted pastel icon tiles (gentle float animation), centred H1 "Learn new skills, / advance your career." (second line accent), green hand-drawn underline stroke, subtitle, one primary button "Browse courses". No adviser button, no course-count pill.
2. **Bento grid** (all 3 top cards same height ~380px):
   - Large framed ImageReel card (light-blue frame) with "★ 4.8/5 average rating" pill, pulsing play button + "See how learning works · 1:24 · Course tour" (opens a video modal; the video URL is a TODO config value)
   - Column: butter card "Learn from industry experts" with overlapping avatar stack; lavender card with an auto-scrolling vertical list of category/skill pills (fade top/bottom)
   - Dark stats card: 4 stats (learners, courses, completion %, rating — from a public stats endpoint or config), then "Build skills. Grow your career." text **above** the climbing line chart (text must never overlap the line)
   - Bottom row: `#EEF3F9` card containing a white "Continue learning" course card (image, progress bar, lesson — for logged-out visitors show a sample; for logged-in learners use their resume data), a yellow "Interactive lessons" tile and a blue "24/7 · Learn at your own pace" tile; plus mint "Earn a certificate you can share" card with a tilted photo.
3. **Featured courses** — angled `off` section; category chips filter; grid of `CourseCard` from `featured=true`; "Browse all courses" outline button.
4. **How it works** — framed ImageReel with centred play button, floating testimonial chip, 3 numbered step cards on tinted backgrounds.
5. **Reviews** — heading, dark band with angled top, 4 pastel review cards (★★★★★, quote, avatar, name, course) from published reviews.
6. **Final CTA** — light-blue rounded panel "Ready when you are · Your first lesson is only a minute away", "Create your account" + "Browse courses", arch-cropped photo on an accent semicircle.
7. Footer.
Remove the home "Explore by category" section (categories live in the mega menu now).

## Catalog (`app/(public)/catalog/*`)
- Hero: gradient `#DCEAFB → #EFF5FD → #FFF3DF`, angled bottom, breadcrumb, H1 "Find your **next** course", subtitle, search bar with dark Search button; right: arch-framed ImageReel portrait on an accent half-circle + "🎓 Certificate included" and "N courses · N categories" chips. When filtered to a category, the H1/description come from the category.
- Left filters: search, Category checkboxes with counts (+ sub-categories under the selected one), Level chips, Price range slider, "New courses every month" subscribe card (replaces "Training a team?").
- Results: count, sort select (Most popular, Newest, Price low→high, Rating), Clear filters, CourseCard grid (with short description), pagination.

## Course detail (`app/(public)/courses/[slug]/*`)
- Header: **category-tinted, light** (matches catalog hero) — gradient `category.color → lighter tint → white`, angled bottom (`clip-path: polygon(0 0,100% 0,100% 80%,0 100%)`), large soft circle top-right in the category colour. Dark text; category pill uses the category's ink colour (blue #2F6FDB / lavender #4B3AA8 / mint #1F7A4E / butter #8A5A00 — add an `ink` value alongside `color` in the Category model/seed); level pill white; Bestseller pill #FFD98A; rating in a white pill. Breadcrumb, category pill + level + "Bestseller" (if top seller), H1, short description, rating + review count, instructor line (**only if instructor exists**).
- Content column overlaps the header by ~96px (give the content wrapper `position:relative; z-index:2` so it paints above the header): stat strip (N lessons · duration · Certificate), underline tabs (Overview, Curriculum, Instructor*, Reviews, FAQ — tabs scroll to sections; hide Instructor tab when none).
- Sections: About · What you'll learn (green check circles) · "What sets this course apart" (6 perk cards on `#EEF3FA`, from `highlights`) · "Who is this course for?" (butter panel with arch photo) · Course curriculum (module accordion: number tile, title, "N lessons · M min"; lessons with durations; **no Preview tag**) · Your instructor (optional) · "Earn a certificate you can be proud of" banner (chips: Instant PDF download, Shareable link, Unique certificate ID; "Enrol and get started") · Reviews (published, paginated) · FAQs accordion.
- **Full section order (v2 update)** — each hidden when its list is empty: **Overview** [About → Course highlights (`highlights`, same green-check 2-col list style as What you'll learn) → What sets this course apart] → **Learning Outcomes** [What you'll learn] → **Who's it for?** [Who is this course for?] → **Entry Requirements** (`entryRequirements`: bordered card, heading left, numbered rows right) → Curriculum → Instructor (optional) → Certificate banner → **Learner reviews** (sort select; `#F3F7FC` summary with big average, stars, count and 5→1 percentage bars; 2-col review cards with initials avatar, name, relative date, stars, comment; "Show more reviews" paginates) → **FAQs** (accordion cards, first open, round +/− button turns accent when open). Tab bar labels, in order: Overview · Learning Outcomes · Who's it for? · Entry Requirements · Curriculum · Instructor · Reviews · FAQ (hide a tab when its section is hidden). Tabs smooth-scroll to sections with a scrollspy underline.
- **Guest enrol modal** (`EnrollButton.tsx`, restyle the existing guest modal): when a logged-out user clicks "Enrol now" or "Enrol and get started", open a split modal — left: course thumbnail in a light-blue frame with a floating white course card (category, title, rating · lessons, price); right: close button, horizontal logo, "Sign in to enrol", short copy, Continue with Google, "or" divider, primary "Create free account" → `/register?redirect=/courses/{slug}`, outline "Sign in" → `/login?redirect=…`, three small benefit pills. Backdrop `rgba(22,27,38,.55)` + blur, click backdrop / Esc closes, focus trapped. Stacks vertically on mobile (image on top, shorter).
- **Price card** (right column, first, sticky `top:84px`): course thumbnail with level pill, price (+ compare-at + `NN% OFF` only when discounted), primary "Enrol now" (existing `EnrollButton` logic), outline "Add to cart", "This course includes" list from `courseIncludes`. No pay-monthly, countdown, guarantee or coupon.
- Mobile: price card moves above content and is **not** sticky (avoid covering content).

## Marketing images needed (`public/images/marketing/`)
`hero-1..4.jpg` (hero reel), `how-1..4.jpg`, `catalog-1..4.jpg` (portraits), `experts-1..4.jpg` (avatars), `strip-course.jpg`, `certificate.jpg`, `cta-portrait.png` (cut-out), `who-for.png` (cut-out). Use placeholders until real photos are supplied.

## Acceptance checklist
- [ ] Mega menu shows real categories/sub-categories and popular courses
- [ ] Featured grid shows only `isFeatured` courses and filters by category chip
- [ ] Course with no instructor: no instructor line, section or tab
- [ ] Discount badge only when compare-at > price
- [ ] Price card sticks on desktop, not on mobile
- [ ] Reduced-motion disables reels/floats
- [ ] Lighthouse: images lazy-loaded, LCP image prioritised
