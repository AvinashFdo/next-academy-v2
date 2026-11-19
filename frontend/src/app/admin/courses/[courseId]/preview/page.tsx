'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { AlertTriangle, BookOpen, Check, Loader2, X } from 'lucide-react';
import { apiGet } from '@/lib/api';
import { getImageUrl, formatPrice } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import Avatar from '@/components/common/Avatar';
import CourseDetailTabs from '@/app/(public)/courses/[slug]/CourseDetailTabs';
import type { CourseDetail, CourseReview, ReviewBreakdownBar } from '@/app/(public)/courses/[slug]/page';

const LEVEL_LABELS: Record<CourseDetail['level'], string> = {
  BEGINNER: 'Beginner',
  INTERMEDIATE: 'Intermediate',
  ADVANCED: 'Advanced',
};

const STATUS_COPY: Record<string, string> = {
  DRAFT: 'DRAFT',
  UNPUBLISHED: 'UNPUBLISHED',
  PUBLISHED: 'PUBLISHED',
  ARCHIVED: 'ARCHIVED',
};

export default function CoursePreviewPage() {
  const params = useParams<{ courseId: string }>();
  const courseId = params.courseId;

  const [course, setCourse] = useState<(CourseDetail & { status: string }) | null>(null);
  const [reviews, setReviews] = useState<CourseReview[]>([]);
  const [reviewTotal, setReviewTotal] = useState(0);
  const [reviewTotalPages, setReviewTotalPages] = useState(0);
  const [reviewBreakdown, setReviewBreakdown] = useState<ReviewBreakdownBar[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const courseRes = await apiGet<{ course: CourseDetail & { status: string } }>(`/api/courses/${courseId}/preview`);
        if (!active) return;
        setCourse(courseRes.data.course);

        const [reviewsRes, breakdownRes] = await Promise.all([
          apiGet<{ reviews: CourseReview[]; total: number; totalPages: number }>(
            `/api/courses/${courseRes.data.course.id}/reviews?limit=6&sort=recent`
          ).catch(() => ({ data: { reviews: [], total: 0, totalPages: 0 } })),
          apiGet<{ breakdown: ReviewBreakdownBar[] }>(
            `/api/courses/${courseRes.data.course.id}/reviews/breakdown`
          ).catch(() => ({ data: { breakdown: [] } })),
        ]);
        if (!active) return;
        setReviews(reviewsRes.data.reviews ?? []);
        setReviewTotal(reviewsRes.data.total ?? 0);
        setReviewTotalPages(reviewsRes.data.totalPages ?? 0);
        setReviewBreakdown(breakdownRes.data.breakdown ?? []);
      } catch (err: unknown) {
        if (!active) return;
        const status = (err as { response?: { status?: number } })?.response?.status;
        setError(status === 404 ? 'Course not found' : 'Failed to load course preview');
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    return () => { active = false; };
  }, [courseId]);

  // Full-viewport overlay — this route is nested under /admin's layout (for
  // the shared RequireAuth guard), but a preview should look exactly like
  // the real public page, not squeezed into the admin sidebar/content area.
  return (
    <div className="fixed inset-0 z-[60] bg-white overflow-y-auto">
      {!bannerDismissed && course && (
        <div className="sticky top-0 z-50 bg-sun text-ink px-6 py-2.5 text-sm font-bold flex items-center justify-between gap-4 flex-wrap">
          <span>
            Preview mode: this course is {STATUS_COPY[course.status] ?? course.status} and not visible to learners
          </span>
          <div className="flex items-center gap-4 shrink-0">
            <Link href={`/admin/courses/${courseId}/edit`} className="underline font-extrabold">
              Back to editor
            </Link>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setBannerDismissed(true)}
              aria-label="Dismiss preview banner"
              className="touch-target"
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>
      )}

      {isLoading && (
        <div className="min-h-screen flex items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-accent" />
        </div>
      )}

      {!isLoading && (error || !course) && (
        <div className="min-h-screen flex flex-col items-center justify-center gap-3 text-center px-6">
          <AlertTriangle className="h-8 w-8 text-danger" />
          <p className="font-bold text-lg">{error ?? 'Course not found'}</p>
          <Link href="/admin/courses" className="text-accent font-bold hover:underline">
            Back to courses
          </Link>
        </div>
      )}

      {!isLoading && course && (
        <main className="bg-white">
          <section className="relative text-ink">
            <div
              className="absolute inset-0 z-0 overflow-hidden pointer-events-none"
              style={{
                background: `linear-gradient(180deg, ${course.categoryDetail?.color ?? 'var(--color-tint-strong)'} 0%, ${course.categoryDetail?.color ?? 'var(--color-tint-strong)'} 70%, color-mix(in srgb, ${course.categoryDetail?.color ?? 'var(--color-tint-strong)'} 45%, white) 88%, #FFFFFF 100%)`,
                clipPath: 'polygon(0 0, 100% 0, 100% 80%, 0 100%)',
              }}
            >
              <div
                className="absolute -top-28 -right-28 w-[440px] h-[440px] rounded-full opacity-50"
                style={{ background: course.categoryDetail?.color ?? 'var(--color-tint-strong)' }}
              />
            </div>
            <div className="max-w-[1240px] mx-auto px-7 pt-9 pb-[180px] relative z-[1]">
              <div className="max-w-[760px]">
                <p className="text-[13px] text-subtle">{course.category}</p>
                <div className="flex gap-2 mt-7 flex-wrap">
                  <span className="bg-accent text-white rounded-full px-3 py-1.5 text-xs font-extrabold tracking-[.06em] uppercase">
                    {course.category}
                  </span>
                  <span className="bg-white border border-border rounded-full px-3 py-1.5 text-xs font-bold text-ink">
                    {LEVEL_LABELS[course.level]}
                  </span>
                </div>
                <h1 className="mt-4 text-[clamp(36px,4.4vw,56px)] leading-[1.06] tracking-[-0.03em] font-extrabold">
                  {course.title}
                </h1>
                <p className="mt-4 text-lg leading-relaxed text-body">
                  {course.shortDescription}
                </p>
                <div className="flex gap-5 items-center mt-5 flex-wrap text-[15px]">
                  {course.ratingCount > 0 && (
                    <span className="bg-white rounded-full px-4 py-2 shadow-[0_10px_24px_-14px_rgba(20,35,70,.35)]">
                      <b>{course.ratingAvg.toFixed(1)}</b>{' '}
                      <span className="text-star">★★★★★</span>{' '}
                      <span className="text-subtle">({course.ratingCount} review{course.ratingCount !== 1 ? 's' : ''})</span>
                    </span>
                  )}
                  {course.instructorDetail && (
                    <span className="flex items-center gap-2">
                      <Avatar name={course.instructorDetail.name} profileImage={course.instructorDetail.photo} size="sm" />
                      by <b>{course.instructorDetail.name}</b>
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>

          <section className="relative z-10 max-w-[1240px] mx-auto px-7 pb-[100px] -mt-[120px] flex flex-col lg:flex-row-reverse gap-8 items-start flex-wrap">
            <aside className="flex-[0_1_360px] min-w-[300px] w-full lg:sticky lg:top-[84px] lg:self-start z-[5] bg-white rounded-[24px] shadow-modal border border-border overflow-hidden">
              <div className="relative h-[210px] bg-tint-strong">
                {getImageUrl(course.thumbnail) ? (
                  <Image src={getImageUrl(course.thumbnail)!} alt={course.title} fill className="object-cover" priority sizes="360px" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <BookOpen className="h-10 w-10 text-accent-soft" />
                  </div>
                )}
              </div>
              <div className="px-[22px] pt-5 pb-6">
                <div className="flex items-baseline gap-2.5 flex-wrap">
                  {course.type === 'FREE' ? (
                    <span className="text-[38px] font-extrabold tracking-[-0.02em] text-ink">Free</span>
                  ) : (
                    <>
                      <span className="text-[38px] font-extrabold tracking-[-0.02em] text-ink">{formatPrice(course.price)}</span>
                      {!!(course.compareAtPrice && course.compareAtPrice > course.price) && (
                        <span className="text-base text-faint line-through">{formatPrice(course.compareAtPrice)}</span>
                      )}
                    </>
                  )}
                </div>

                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  disabled
                  className="w-full mt-[18px] bg-accent/40 shadow-none cursor-not-allowed"
                >
                  Enrol now (preview)
                </Button>

                <p className="text-xs text-faint text-center mt-3">
                  {course.type === 'FREE' ? 'No payment required' : 'One-time payment, lifetime access'}
                </p>

                <div className="border-t border-border my-5" />

                <div>
                  <h4 className="text-[15px] font-bold text-ink mb-3">This course includes</h4>
                  <ul className="flex flex-col gap-2.5">
                    {(course.courseIncludes.length > 0
                      ? course.courseIncludes
                      : [
                          `${course.totals.lessons} lesson${course.totals.lessons !== 1 ? 's' : ''}`,
                          `${course.duration} of content`,
                          ...(course.instructorDetail ? [`Taught by ${course.instructor}`] : []),
                          `${LEVEL_LABELS[course.level]} level`,
                          'Certificate of completion',
                        ]
                    ).map((item, i) => (
                      <li key={i} className="flex items-center gap-2.5 text-sm text-body">
                        <Check className="h-4 w-4 text-success shrink-0" strokeWidth={3} />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </aside>

            <div className="flex-[1_1_400px] min-w-0">
              <div className="bg-white rounded-[20px] shadow-[0_20px_50px_-30px_rgba(20,35,70,.35)] grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
                <div className="px-[22px] py-5 border-r border-border">
                  <div className="text-[22px] font-extrabold">{course.totals.lessons} lesson{course.totals.lessons !== 1 ? 's' : ''}</div>
                  <div className="text-[13px] text-subtle mt-0.5">Video + exercises</div>
                </div>
                <div className="px-[22px] py-5 border-r border-border">
                  <div className="text-[22px] font-extrabold">{course.duration}</div>
                  <div className="text-[13px] text-subtle mt-0.5">Start anytime, learn your way</div>
                </div>
                <div className="px-[22px] py-5">
                  <div className="text-[22px] font-extrabold">Certificate</div>
                  <div className="text-[13px] text-subtle mt-0.5">Shareable on LinkedIn</div>
                </div>
              </div>

              <CourseDetailTabs
                course={course}
                reviews={reviews}
                reviewTotal={reviewTotal}
                reviewTotalPages={reviewTotalPages}
                reviewBreakdown={reviewBreakdown}
                previewMode
              />
            </div>
          </section>
        </main>
      )}
    </div>
  );
}
