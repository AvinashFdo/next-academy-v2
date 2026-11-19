'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { Check, ChevronDown, ChevronUp, Minus, Plus, Star } from 'lucide-react';
import { getImageUrl } from '@/lib/utils';
import { apiGet } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import Avatar from '@/components/common/Avatar';
import EnrollButton from '@/components/course/EnrollButton';
import MyReviewPanel, { panelKindOf, useMyReview, type MineResponse } from '@/components/reviews/MyReviewPanel';
import type { CourseDetail, CourseReview, ReviewBreakdownBar } from './page';

// ─── Sections — rendered as one continuous scroll; the tab bar is anchor
// navigation into this same flow, not a switch between hidden panels ────────

type SectionId =
  | 'overview'
  | 'learning-outcomes'
  | 'whos-it-for'
  | 'entry-requirements'
  | 'curriculum'
  | 'instructor'
  | 'reviews'
  | 'faq';

interface SectionTab {
  id: SectionId;
  label: string;
}

const REVIEW_CARD_BG = ['bg-tint-strong', 'bg-butter', 'bg-lavender', 'bg-mint'];

function relativeDate(iso: string): string {
  const diffDays = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (diffDays < 1) return 'Today';
  if (diffDays === 1) return '1 day ago';
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffDays < 30) { const w = Math.floor(diffDays / 7); return `${w} week${w !== 1 ? 's' : ''} ago`; }
  if (diffDays < 365) { const m = Math.floor(diffDays / 30); return `${m} month${m !== 1 ? 's' : ''} ago`; }
  const y = Math.floor(diffDays / 365);
  return `${y} year${y !== 1 ? 's' : ''} ago`;
}

function initialsOf(name: string): string {
  return name.trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
}

interface CourseDetailTabsProps {
  course: CourseDetail;
  reviews: CourseReview[];
  reviewTotal: number;
  reviewTotalPages: number;
  reviewBreakdown: ReviewBreakdownBar[];
  /** Admin preview mode — replaces the certificate-banner EnrollButton with
   * a disabled notice, since there's no real enrollment to take here. */
  previewMode?: boolean;
}

export default function CourseDetailTabs({
  course,
  reviews: initialReviews,
  reviewTotal,
  reviewTotalPages,
  reviewBreakdown,
  previewMode = false,
}: CourseDetailTabsProps) {
  const hasReviews = reviewTotal > 0;
  // The signed-in learner's own review state (null for guests, staff and the admin preview).
  const { mine, learnerId, reload: reloadMine } = useMyReview(course.id, !previewMode);
  const showReviews = hasReviews || panelKindOf(mine) !== null;

  const tabs: SectionTab[] = useMemo(() => [
    { id: 'overview', label: 'Overview' },
    ...(course.learningOutcomes.length > 0 ? [{ id: 'learning-outcomes' as const, label: 'Learning Outcomes' }] : []),
    ...(course.whoIsItFor.length > 0 ? [{ id: 'whos-it-for' as const, label: "Who's it for?" }] : []),
    ...(course.entryRequirements.length > 0 ? [{ id: 'entry-requirements' as const, label: 'Entry Requirements' }] : []),
    { id: 'curriculum', label: 'Curriculum' },
    ...(course.instructorDetail ? [{ id: 'instructor' as const, label: 'Instructor' }] : []),
    ...(showReviews ? [{ id: 'reviews' as const, label: 'Reviews' }] : []),
    ...(course.faqs.length > 0 ? [{ id: 'faq' as const, label: 'FAQ' }] : []),
  ], [course.learningOutcomes.length, course.whoIsItFor.length, course.entryRequirements.length, course.instructorDetail, showReviews, course.faqs.length]);

  const [activeTab, setActiveTab] = useState<SectionId>('overview');
  const [openModule, setOpenModule] = useState(0);
  const [expandedFaq, setExpandedFaq] = useState<number | null>(0);
  const navRef = useRef<HTMLDivElement>(null);

  // Scrollspy: a section becomes active when its HEADING reaches the sticky nav (not the
  // section's top edge, which sits higher because of the heading's margin). Positions are
  // read live on scroll, one check per frame. Near the very bottom of the page the last
  // section wins, because it may never be able to reach the nav.
  const anchorOf = (id: string): HTMLElement | null => {
    const section = document.getElementById(id);
    return section?.querySelector<HTMLElement>('h2') ?? section;
  };
  const NAV_GAP = 12; // px between the nav's bottom edge and the heading it lands on
  useEffect(() => {
    let frame = 0;

    const update = () => {
      frame = 0;
      const navBottom = navRef.current?.getBoundingClientRect().bottom ?? 112;
      const line = navBottom + NAV_GAP + 8; // a little tolerance so a clicked section always reads as active
      let current: SectionId = tabs[0]?.id ?? 'overview';
      for (const tab of tabs) {
        const el = anchorOf(tab.id);
        if (el && el.getBoundingClientRect().top <= line) current = tab.id;
      }
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (atBottom && tabs.length) current = tabs[tabs.length - 1].id;
      setActiveTab(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [tabs]);

  // On a phone the tab strip scrolls sideways: keep the active tab in view (the strip only, never the page).
  useEffect(() => {
    const nav = navRef.current;
    const link = nav?.querySelector<HTMLElement>(`a[href="#${activeTab}"]`);
    if (!nav || !link) return;
    nav.scrollTo({ left: link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2, behavior: 'smooth' });
  }, [activeTab]);

  const scrollToSection = (id: SectionId) => {
    // Land the section's heading just under the sticky nav.
    const target = anchorOf(id);
    if (target) {
      const navBottom = navRef.current?.getBoundingClientRect().bottom ?? 112;
      window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - navBottom - NAV_GAP, behavior: 'smooth' });
    }
  };


  // "What sets this course apart" — platform-wide, not per-course data.
  // Fixed set of 6, shown identically on every course.
  const perks = [
    { t: 'Learn at your own pace', d: 'Watch lessons whenever suits you, on any device.' },
    { t: 'Lifetime access', d: 'Revisit lessons and updates any time.' },
    { t: 'Real-world exercises', d: 'Apply every module to your own work.' },
    { t: 'Downloadable resources', d: 'Workbooks and materials to keep.' },
    { t: 'Quizzes and Assessments', d: 'Check your understanding as you go.' },
    { t: 'Shareable certificate', d: 'Add it to your CV and LinkedIn.' },
  ];
  const PERK_BG = ['bg-tint-strong', 'bg-butter', 'bg-lavender', 'bg-mint'];

  return (
    <>
      {/* Anchor nav — sticky just under the fixed navbar (h-16). Stays on one
          line and scrolls horizontally (with a thin visible scrollbar)
          instead of wrapping to a second line. */}
      <div
        ref={navRef}
        className="course-tab-nav sticky top-16 z-30 bg-white flex gap-x-1 overflow-x-auto overflow-y-hidden border-b-[1.5px] border-border mt-9"
        style={{ scrollSnapType: 'x proximity' }}
      >
        {tabs.map((tab) => (
          <a
            key={tab.id}
            href={`#${tab.id}`}
            onClick={(e) => { e.preventDefault(); scrollToSection(tab.id); }}
            className={`flex-none border-none bg-transparent text-[15px] px-4 py-3.5 cursor-pointer whitespace-nowrap border-b-2 -mb-[1.5px] transition-colors ${
              activeTab === tab.id ? 'font-semibold text-ink border-accent' : 'font-medium text-faint border-transparent hover:text-ink'
            }`}
            style={{ scrollSnapAlign: 'start' }}
          >
            {tab.label}
          </a>
        ))}
      </div>

      {/* OVERVIEW — About → Course highlights → What sets this course apart */}
      <section id="overview" data-section-id="overview" className="scroll-mt-[120px]">
        <h2 className="mt-9 text-[26px] sm:text-[30px] tracking-[-0.02em] font-extrabold">About this course</h2>
        <div className="mt-3.5">
          {course.description.split('\n').map((para, i) => (
            para.trim() && (
              <p key={i} className="text-base leading-[1.7] text-body mb-3">{para}</p>
            )
          ))}
        </div>

        {course.highlights.length > 0 && (
          <>
            <h2 className="mt-10 text-2xl tracking-[-0.02em] font-extrabold">Course highlights</h2>
            <div className="grid gap-3 mt-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
              {course.highlights.map((highlight, i) => (
                <div key={i} className="flex gap-2.5 text-[15px] leading-normal text-body">
                  <span className="flex-none size-[22px] rounded-full bg-success-bg text-success-text grid place-items-center text-xs font-extrabold">
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                  {highlight}
                </div>
              ))}
            </div>
          </>
        )}

        {/* Always shown — a platform-wide section, not per-course data */}
        <div className="mt-11 bg-[#EEF3FA] rounded-frame p-5 sm:p-8">
          <h2 className="text-[26px] tracking-[-0.02em] font-extrabold">What sets this course apart</h2>
          <p className="mt-2 text-sm text-muted">Flexible learning, real support, and extras included with every enrolment.</p>
          <div className="grid gap-3.5 mt-5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
            {perks.map((perk, i) => (
              <div key={perk.t} className="bg-white rounded-[18px] p-5">
                <span className={`size-[38px] rounded-control ${PERK_BG[i % PERK_BG.length]} grid place-items-center font-extrabold text-[15px]`}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div className="font-bold text-[15px] mt-3.5">{perk.t}</div>
                <div className="text-sm text-muted mt-1 leading-normal">{perk.d}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* LEARNING OUTCOMES */}
      {course.learningOutcomes.length > 0 && (
        <section id="learning-outcomes" data-section-id="learning-outcomes" className="scroll-mt-[120px]">
          <h2 className="mt-11 text-2xl tracking-[-0.02em] font-extrabold">What you&apos;ll learn</h2>
          <div className="grid gap-3 mt-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
            {course.learningOutcomes.map((outcome, i) => (
              <div key={i} className="flex gap-2.5 text-[15px] leading-normal text-body">
                <span className="flex-none size-[22px] rounded-full bg-success-bg text-success-text grid place-items-center text-xs font-extrabold">
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
                {outcome}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* WHO'S IT FOR? */}
      {course.whoIsItFor.length > 0 && (
        <section id="whos-it-for" data-section-id="whos-it-for" className="scroll-mt-[120px] mt-11 bg-butter rounded-frame pt-[30px] px-5 sm:px-8 flex gap-6 items-end flex-wrap overflow-hidden">
          <div className="flex-[1_1_320px] pb-[30px]">
            <h2 className="text-[26px] tracking-[-0.02em] font-extrabold">Who is this course for?</h2>
            <div className="flex flex-col gap-2.5 mt-4 text-[15px] text-body leading-normal">
              {course.whoIsItFor.map((item, i) => (
                <div key={i}>• {item}</div>
              ))}
            </div>
          </div>
          <div className="flex-none w-[200px] h-[220px] relative">
            <div className="absolute inset-x-0 top-10 bottom-0 rounded-t-full bg-star" />
            <Image
              src="/images/marketing/who-for.png"
              alt=""
              width={160}
              height={210}
              className="absolute left-5 bottom-0 w-40 h-[210px] object-cover rounded-t-full bg-butter"
            />
          </div>
        </section>
      )}

      {/* ENTRY REQUIREMENTS — same plain heading + grid style as Learning
          Outcomes, with numbered badges instead of check marks */}
      {course.entryRequirements.length > 0 && (
        <section id="entry-requirements" data-section-id="entry-requirements" className="scroll-mt-[120px]">
          <h2 className="mt-11 text-2xl tracking-[-0.02em] font-extrabold">Entry requirements</h2>
          <div className="grid gap-3 mt-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
            {course.entryRequirements.map((req, i) => (
              <div key={i} className="flex gap-2.5 text-[15px] leading-normal text-body">
                <span className="flex-none size-[22px] rounded-full bg-header grid place-items-center text-xs font-extrabold text-accent-deep">
                  {i + 1}
                </span>
                {req}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* CURRICULUM — grouped into modules, per the design rules */}
      <section id="curriculum" data-section-id="curriculum" className="scroll-mt-[120px]">
        <div className="mt-11 flex justify-between items-end flex-wrap gap-2">
          <h2 className="text-[26px] tracking-[-0.02em] font-extrabold">Course curriculum</h2>
          <div className="text-sm text-subtle">
            {course.totals.modules} module{course.totals.modules !== 1 ? 's' : ''} · {course.totals.lessons} lesson{course.totals.lessons !== 1 ? 's' : ''} · {course.duration}
          </div>
        </div>
        <div className="mt-4 border border-border-strong rounded-[20px] overflow-hidden">
          {course.modules.map((module, i) => {
            const isOpen = openModule === i;
            const moduleMinutes = module.lessons.reduce((sum, l) => sum + (l.durationMinutes ?? 0), 0);
            return (
              <div key={module.id} className={i > 0 ? 'border-t border-border-strong' : ''}>
                <button
                  onClick={() => setOpenModule(isOpen ? -1 : i)}
                  className={`w-full flex items-center gap-3.5 px-5 py-[18px] text-left transition-colors ${isOpen ? 'bg-off' : 'bg-white hover:bg-off'}`}
                >
                  <span className="flex-none size-[34px] rounded-[10px] bg-white border border-border-strong grid place-items-center font-extrabold text-[13px]">
                    {i + 1}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-base">{module.title}</div>
                    <div className="text-[13px] text-subtle mt-0.5">
                      {module.lessons.length} lesson{module.lessons.length !== 1 ? 's' : ''}
                      {moduleMinutes > 0 && ` · ${moduleMinutes} min`}
                    </div>
                  </div>
                  {isOpen ? <ChevronUp className="h-4 w-4 text-subtle" /> : <ChevronDown className="h-4 w-4 text-subtle" />}
                </button>
                {isOpen && (
                  <div className="pt-1.5 pb-4 pl-14 sm:pl-[68px] pr-4 sm:pr-5 flex flex-col">
                    {module.lessons.map((lesson) => (
                      <div key={lesson.id} className="flex justify-between gap-3 py-2.5 border-b border-dashed border-border last:border-b-0 text-sm text-body">
                        <span>{lesson.title}</span>
                        {lesson.durationMinutes != null && (
                          <span className="text-faint shrink-0">{lesson.durationMinutes} min</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* INSTRUCTOR */}
      {course.instructorDetail && (
        <section id="instructor" data-section-id="instructor" className="scroll-mt-[120px]">
          <h2 className="mt-11 text-2xl tracking-[-0.02em] font-extrabold">Your instructor</h2>
          <div className="mt-4 flex gap-[22px] items-center flex-wrap border border-border-strong rounded-card p-5">
            {getImageUrl(course.instructorDetail.photo) ? (
              <Image
                src={getImageUrl(course.instructorDetail.photo)!}
                alt={course.instructorDetail.name}
                width={110}
                height={110}
                className="rounded-card object-cover size-[110px] bg-off"
              />
            ) : (
              <Avatar name={course.instructorDetail.name} className="size-[110px] rounded-card text-2xl" />
            )}
            <div className="flex-[1_1_300px]">
              <div className="font-extrabold text-[19px]">{course.instructorDetail.name}</div>
              {course.instructorDetail.title && (
                <div className="text-sm text-accent font-semibold mt-0.5">{course.instructorDetail.title}</div>
              )}
              {course.instructorDetail.bio && (
                <p className="mt-2 text-sm leading-relaxed text-muted">{course.instructorDetail.bio}</p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* CERTIFICATE BANNER — sits between Instructor and Reviews, not a tab */}
      <div className="mt-11 bg-tint-strong rounded-frame pt-[30px] px-5 sm:px-8 flex gap-6 items-end flex-wrap overflow-hidden">
        <div className="flex-[1_1_320px] pb-[30px]">
          <p className="text-sm font-semibold text-accent-deep">When you finish</p>
          <h2 className="mt-1.5 text-[26px] tracking-[-0.02em] font-extrabold">Earn a certificate you can be proud of</h2>
          <p className="mt-2.5 text-[15px] leading-relaxed text-body">
            Complete every module to receive a digital certificate. Download it, add it to your CV and share it on LinkedIn.
          </p>
          <div className="flex gap-2 flex-wrap mt-4">
            {['Instant PDF download', 'Shareable link', 'Unique certificate ID'].map((t) => (
              <span key={t} className="bg-white rounded-full px-3 py-1.5 text-[13px] font-semibold">{t}</span>
            ))}
          </div>
          <div className="max-w-[280px]">
            {previewMode ? (
              <Button
                type="button"
                variant="dark"
                size="lg"
                disabled
                className="w-full mt-[18px] bg-ink/40 disabled:opacity-100"
              >
                Enrol now (preview)
              </Button>
            ) : (
              <EnrollButton
                courseId={course.id}
                courseSlug={course.slug}
                courseType={course.type}
                price={course.price}
                title={course.title}
                category={course.category}
                thumbnail={course.thumbnail}
                rating={course.ratingAvg}
                lessonsCount={course.totals.lessons}
                variant="dark"
                idleLabel="Enrol and get started"
              />
            )}
          </div>
        </div>
        <div className="flex-none w-[200px] h-[200px] relative">
          <div className="absolute inset-x-0 top-10 bottom-0 rounded-t-full bg-success" />
          <Image
            src="/images/marketing/certificate.jpg"
            alt=""
            width={160}
            height={190}
            className="absolute left-5 bottom-0 w-40 h-[190px] object-cover rounded-t-full bg-mint"
          />
        </div>
      </div>

      {/* REVIEWS — rating summary + breakdown bars, then individual cards */}
      {showReviews && (
        <ReviewsSection
          course={{ id: course.id, title: course.title, thumbnail: course.thumbnail }}
          mine={mine}
          learnerId={learnerId}
          reloadMine={reloadMine}
          courseId={course.id}
          initialReviews={initialReviews}
          initialTotalPages={reviewTotalPages}
          ratingAvg={course.ratingAvg}
          ratingCount={course.ratingCount}
          breakdown={reviewBreakdown}
        />
      )}

      {/* FAQ — first card open by default; round +/− toggle turns accent when open */}
      {course.faqs.length > 0 && (
        <section id="faq" data-section-id="faq" className="scroll-mt-[120px]">
          <h2 className="mt-12 text-[26px] tracking-[-0.02em] font-extrabold">Frequently asked questions</h2>
          <div className="mt-4 flex flex-col gap-2.5">
            {course.faqs.map((faq, i) => {
              const isOpen = expandedFaq === i;
              return (
                <div key={i} className={`rounded-[18px] overflow-hidden border ${isOpen ? 'border-tint-strong bg-off' : 'border-border bg-white'}`}>
                  <button
                    onClick={() => setExpandedFaq(isOpen ? null : i)}
                    className="w-full flex items-center gap-4 px-5 py-[18px] text-left"
                  >
                    <span className="flex-1 font-bold text-base leading-snug">{faq.question}</span>
                    <span className={`flex-none size-[30px] rounded-full grid place-items-center transition-colors ${isOpen ? 'bg-accent text-white' : 'bg-header text-ink'}`}>
                      {isOpen ? <Minus className="h-4 w-4" strokeWidth={3} /> : <Plus className="h-4 w-4" strokeWidth={3} />}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-5 pr-[66px] text-[15px] leading-[1.65] text-body">
                      {faq.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}

// ─── Reviews section — sort select + rating summary + paginated cards ────────

type ReviewSort = 'recent' | 'highest' | 'lowest';
const REVIEW_SORTS: { value: ReviewSort; label: string }[] = [
  { value: 'recent', label: 'Most recent' },
  { value: 'highest', label: 'Highest rated' },
  { value: 'lowest', label: 'Lowest rated' },
];

function ReviewsSection({
  course,
  mine,
  learnerId,
  reloadMine,
  courseId,
  initialReviews,
  initialTotalPages,
  ratingAvg,
  ratingCount,
  breakdown,
}: {
  course: { id: string; title: string; thumbnail: string | null };
  mine: MineResponse | null;
  learnerId: string | null;
  reloadMine: () => Promise<void>;
  courseId: string;
  initialReviews: CourseReview[];
  initialTotalPages: number;
  ratingAvg: number;
  ratingCount: number;
  breakdown: ReviewBreakdownBar[];
}) {
  const [sort, setSort] = useState<ReviewSort>('recent');
  const [reviews, setReviews] = useState(initialReviews);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(initialTotalPages);
  const [isLoading, setIsLoading] = useState(false);

  const handleSortChange = async (nextSort: ReviewSort) => {
    setSort(nextSort);
    setIsLoading(true);
    try {
      const res = await apiGet<{ reviews: CourseReview[]; totalPages: number }>(
        `/api/courses/${courseId}/reviews?sort=${nextSort}&page=1&limit=6`
      );
      setReviews(res.data.reviews);
      setTotalPages(res.data.totalPages);
      setPage(1);
    } finally {
      setIsLoading(false);
    }
  };

  // After the learner writes, edits or deletes their review, refresh the public list.
  useEffect(() => {
    const refresh = () => {
      apiGet<{ reviews: CourseReview[]; totalPages: number }>(`/api/courses/${courseId}/reviews?sort=${sort}&page=1&limit=6`)
        .then((res) => { setReviews(res.data.reviews); setTotalPages(res.data.totalPages); setPage(1); })
        .catch(() => {});
    };
    window.addEventListener('reviews:mine-changed', refresh);
    return () => window.removeEventListener('reviews:mine-changed', refresh);
  }, [courseId, sort]);

  const handleShowMore = async () => {
    const nextPage = page + 1;
    setIsLoading(true);
    try {
      const res = await apiGet<{ reviews: CourseReview[]; totalPages: number }>(
        `/api/courses/${courseId}/reviews?sort=${sort}&page=${nextPage}&limit=6`
      );
      setReviews((prev) => [...prev, ...res.data.reviews]);
      setTotalPages(res.data.totalPages);
      setPage(nextPage);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <section id="reviews" data-section-id="reviews" className="scroll-mt-[120px]">
      <div className="mt-12 flex justify-between items-end flex-wrap gap-3">
        <h2 className="text-[26px] tracking-[-0.02em] font-extrabold">Learner reviews</h2>
        <Select
          value={sort}
          onValueChange={(v) => v && handleSortChange(v as ReviewSort)}
          items={REVIEW_SORTS}
        >
          <SelectTrigger aria-label="Sort reviews" className="min-w-40 font-semibold text-ink">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {REVIEW_SORTS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {mine && panelKindOf(mine) && (
        <div className="mt-4">
          <MyReviewPanel course={course} mine={mine} reload={reloadMine} />
        </div>
      )}

      {ratingCount > 0 && (
      <div className="mt-4 bg-header rounded-[24px] px-5 sm:px-[26px] py-6 flex gap-7 flex-wrap items-center">
        <div className="flex-none text-center min-w-[150px]">
          <div className="text-[56px] font-extrabold tracking-[-0.04em] leading-none">{ratingAvg.toFixed(1)}</div>
          <div className="flex justify-center gap-0.5 text-star mt-1.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Star key={i} className="h-4 w-4" fill={i < Math.round(ratingAvg) ? 'currentColor' : 'none'} />
            ))}
          </div>
          <div className="text-[13px] text-subtle mt-1">{ratingCount} review{ratingCount !== 1 ? 's' : ''}</div>
        </div>
        <div className="flex-[1_1_260px] flex flex-col gap-2">
          {breakdown.map((bar) => (
            <div key={bar.n} className="flex items-center gap-3 text-[13px] text-body">
              <span className="w-[34px] font-bold whitespace-nowrap">{bar.n} ★</span>
              <span className="flex-1 h-2 rounded-full bg-white overflow-hidden">
                <span className="block h-full bg-star rounded-full" style={{ width: `${bar.percent}%` }} />
              </span>
              <span className="w-[34px] text-right text-subtle">{bar.percent}%</span>
            </div>
          ))}
        </div>
      </div>
      )}

      <div className="grid gap-3.5 mt-3.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
        {reviews.filter((r) => !learnerId || r.userId !== learnerId).map((review, i) => (
          <div key={review.id} className="border border-border rounded-[20px] p-5 flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <span className={`flex-none size-10 rounded-full ${REVIEW_CARD_BG[i % REVIEW_CARD_BG.length]} grid place-items-center font-extrabold text-sm`}>
                {initialsOf(review.user.name)}
              </span>
              <div className="flex-1 min-w-0">
                <div className="font-bold text-[15px]">{review.user.name}</div>
                <div className="text-xs text-faint">{relativeDate(review.createdAt)}</div>
              </div>
              <span className="flex items-center gap-0.5 text-star shrink-0">
                {Array.from({ length: 5 }).map((_, s) => (
                  <Star key={s} className="h-3 w-3" fill={s < review.rating ? 'currentColor' : 'none'} />
                ))}
              </span>
            </div>
            {review.comment && (
              <p className="text-sm leading-relaxed text-body text-pretty">{review.comment}</p>
            )}
          </div>
        ))}
      </div>

      {page < totalPages && (
        <div className="flex justify-center mt-[18px]">
          <Button
            variant="outline"
            size="lg"
            onClick={handleShowMore}
            disabled={isLoading}
            className="bg-white"
          >
            {isLoading ? 'Loading...' : 'Show more reviews'}
          </Button>
        </div>
      )}
    </section>
  );
}
